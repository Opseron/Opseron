import React, { useState } from "react";
import { useTranslation } from "react-i18next";

export interface DealTeamMember {
  userId: string;
  name: string;
  role: string;
}

const TEAM_ROLES = ["owner", "co_owner", "se", "legal"] as const;

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  co_owner: "Co-owner",
  se: "SE",
  legal: "Legal",
};

const getRoleLabel = (t: (key: string) => string, role: string): string => {
  const key = `common.roles.${role}` as const;
  const translated = t(key);
  return translated !== key ? translated : role.replace(/_/g, " ");
};

const ROLE_COLORS: Record<string, { bg: string; color: string }> = {
  owner:    { bg: "var(--op-accent-lt)", color: "var(--op-badge-blue)" },
  co_owner: { bg: "var(--op-accent-lt)", color: "var(--op-success)" },
  se:       { bg: "var(--op-accent-lt)", color: "var(--op-badge-purple)" },
  legal:    { bg: "var(--op-warning-bg)", color: "var(--op-badge-amber)" },
};

const AVATAR_COLORS = [
  "var(--op-accent)", "var(--op-success)", "var(--op-chart-3)", "var(--op-warning)", "var(--op-danger)", "var(--op-text)",
];

interface DealTeamPanelProps {
  members: DealTeamMember[];
  isLoading?: boolean;
  onAdd?: (userId: string, role: string) => void;
  onRemove?: (userId: string) => void;
  isAdding?: boolean;
  isRemoving?: boolean;
}

function RoleBadge({ role, t }: { role: string; t: (key: string) => string }) {
  const cfg = ROLE_COLORS[role] ?? { bg: "var(--op-bg)", color: "var(--op-secondary)" };
  return (
    <span className="op-contact-role-badge" style={{ background: cfg.bg, color: cfg.color }}>
      {getRoleLabel(t, role)}
    </span>
  );
}

export function DealTeamPanel({
  members,
  isLoading,
  onAdd,
  onRemove,
  isAdding,
  isRemoving,
}: DealTeamPanelProps) {
  const { t } = useTranslation();
  const [showAddForm, setShowAddForm] = useState(false);
  const [newUserId, setNewUserId] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newRole, setNewRole] = useState<string>(TEAM_ROLES[0]);

  function handleAdd() {
    if (!newUserId.trim() || !onAdd) return;
    onAdd(newUserId.trim(), newRole);
    setNewUserId("");
    setNewUserName("");
    setNewRole(TEAM_ROLES[0]);
    setShowAddForm(false);
  }

  if (isLoading) {
    return (
      <div className="op-widget__op-skeleton">
        {[1, 2].map(i => (
          <div key={i} className="op-widget__skeleton-bar" style={{ height: 44 }} />
        ))}
      </div>
    );
  }

  return (
    <div className="op-deal-team-panel">
      <div className="op-deal-team-panel__header">{t("leads.dealTeamPanel.title", "Deal Team")}</div>

      {members.length === 0 && !showAddForm ? (
        <div className="op-deal-team-panel__empty">
          <div style={{ fontSize: "1.5rem", marginBottom: 4 }}>TEAM</div>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{t("leads.dealTeamPanel.noMembers", "No team members")}</div>
          <div style={{ fontSize: "0.75rem", marginBottom: 12 }}>{t("leads.dealTeamPanel.buildTeam", "Build your deal team with roles")}</div>
          {onAdd && (
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowAddForm(true)}>
              {t("leads.dealTeamPanel.addMember", "Add Member")}
            </button>
          )}
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
            {members.map((m, i) => {
              const avatarColor = AVATAR_COLORS[i % AVATAR_COLORS.length];
              return (
                <div key={m.userId} className="op-flex-gap-3 op-p-2 op-rounded-md op-border op-bg-surface">
                  <div className="op-contact-role-avatar" style={{ background: avatarColor }}>
                    {(m.name ?? m.userId).charAt(0).toUpperCase()}
                  </div>
                  <div className="op-flex-1 op-min-w-0">
                    <div className="op-text-truncate op-font-semibold op-text-sm">{m.name ?? m.userId}</div>
                  </div>
                  <RoleBadge role={m.role} t={t} />
                  {onRemove && (
                    <button
                      className="op-btn op-btn--ghost op-btn--sm"
                      style={{ padding: "2px 6px", color: "var(--op-badge-red)", flexShrink: 0 }}
                      onClick={() => onRemove(m.userId)}
                      disabled={isRemoving}
                      title={t("actions.remove", "Remove")}
                    >
                      {t("actions.remove", "Remove")}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {onAdd && !showAddForm && (
            <div className="op-mt-2">
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowAddForm(true)}>
                + {t("leads.dealTeamPanel.addMember", "Add Member")}
              </button>
            </div>
          )}
        </>
      )}

      {showAddForm && (
        <div className="op-contact-role-form">
          <div className="op-contact-role-form__grid">
            <div className="op-contact-role-form__group">
              <label className="op-contact-role-form__label op-form-label">User Name</label>
              <input
                className="op-input op-contact-role-form__input"
                placeholder="User name"
                value={newUserName}
                onChange={e => setNewUserName(e.target.value)}
              />
            </div>
            <div className="op-contact-role-form__group">
              <label className="op-contact-role-form__label op-form-label">User ID</label>
              <input
                className="op-input op-contact-role-form__input"
                placeholder="User ID (UUID)"
                value={newUserId}
                onChange={e => setNewUserId(e.target.value)}
              />
            </div>
          </div>
          <div className="op-contact-role-form__group">
            <label className="op-contact-role-form__label op-form-label">Role</label>
            <select
              className="op-input op-contact-role-form__input"
              value={newRole}
              onChange={e => setNewRole(e.target.value)}
            >
              {TEAM_ROLES.map(r => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>
          <div className="op-contact-role-form__actions">
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowAddForm(false)}>Cancel</button>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={handleAdd}
              disabled={!newUserId.trim() || isAdding}
            >
              {isAdding ? "Adding…" : "Add"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
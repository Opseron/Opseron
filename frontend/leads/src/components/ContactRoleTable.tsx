import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";

const getRoleLabel = (t: (key: string) => string, role: string): string => {
  const key = `common.roles.${role}` as const;
  const translated = t(key);
  return translated !== key ? translated : role.replace(/_/g, " ");
};

export interface ContactRoleEntry {
  contactId: string;
  name: string;
  role: string;
}

const CONTACT_ROLES = [
  "decision_maker",
  "influencer",
  "champion",
  "blocker",
  "economic_buyer",
  "technical_buyer",
] as const;

const ROLE_LABELS: Record<string, string> = {
  decision_maker:  "Decision Maker",
  influencer:      "Influencer",
  champion:        "Champion",
  blocker:         "Blocker",
  economic_buyer:  "Economic Buyer",
  technical_buyer: "Technical Buyer",
};

const ROLE_COLORS: Record<string, { bg: string; color: string }> = {
  decision_maker:  { bg: "var(--op-accent-lt)", color: "var(--op-badge-blue)" },
  influencer:      { bg: "var(--op-accent-lt)", color: "var(--op-success)" },
  champion:        { bg: "var(--op-accent-lt)", color: "var(--op-badge-purple)" },
  blocker:         { bg: "var(--op-danger-bg)", color: "var(--op-badge-red)" },
  economic_buyer:  { bg: "var(--op-warning-bg)", color: "var(--op-badge-amber)" },
  technical_buyer: { bg: "var(--op-accent-lt)", color: "var(--op-info)" },
};

interface ContactRoleTableProps {
  contacts: ContactRoleEntry[];
  isLoading?: boolean;
  onAdd?: (contactId: string, role: string) => void;
  onRemove?: (contactId: string) => void;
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

export function ContactRoleTable({
  contacts,
  isLoading,
  onAdd,
  onRemove,
  isAdding,
  isRemoving,
}: ContactRoleTableProps) {
  const { t } = useTranslation();
  const [showAddForm, setShowAddForm] = useState(false);
  const [newContactId, setNewContactId] = useState("");
  const [newContactName, setNewContactName] = useState("");
  const [newRole, setNewRole] = useState<string>(CONTACT_ROLES[0]);

  function handleAdd() {
    if (!newContactId.trim() || !onAdd) return;
    onAdd(newContactId.trim(), newRole);
    setNewContactId("");
    setNewContactName("");
    setNewRole(CONTACT_ROLES[0]);
    setShowAddForm(false);
  }

  if (isLoading) {
    return (
      <div className="op-widget__op-skeleton">
        {[1, 2].map(i => (
          <div key={i} className="op-widget__skeleton-bar" />
        ))}
      </div>
    );
  }

  return (
    <div>
      {contacts.length === 0 && !showAddForm ? (
        <div className="op-empty-state">
          <div className="op-empty-state__icon">ROLE</div>
          <div className="op-empty-state__title">{t("common.noContactsLinked", "No contacts linked")}</div>
          <div className="op-empty-state__hint">{t("leads.addContactsWithRoles", "Add contacts with their roles in this deal")}</div>
          {onAdd && (
            <button className="op-btn op-btn--primary op-btn--sm op-mt-2" onClick={() => setShowAddForm(true)}>
              {t("actions.add", "Add")} {t("common.contact", "Contact")}
            </button>
          )}
        </div>
      ) : (
        <>
          <table className="op-contact-role-table">
            <thead>
              <tr>
                <th>{t("common.contact", "Contact")}</th>
                <th>{t("common.role", "Role")}</th>
                {onRemove && <th style={{ width: 40 }} />}
              </tr>
            </thead>
            <tbody>
              {contacts.map(c => (
                <tr key={c.contactId}>
                  <td>
                    <div className="op-flex-gap-2">
                      <div className="op-contact-role-avatar" style={{ background: "var(--op-brand)" }}>
                        {(c.name ?? c.contactId).charAt(0).toUpperCase()}
                      </div>
                      <CrossModuleLink
                        module="contact"
                        id={c.contactId}
                        label={c.name ?? c.contactId}
                      />
                    </div>
                  </td>
                  <td>
                    <RoleBadge role={c.role} t={t} />
                  </td>
                  {onRemove && (
                    <td style={{ textAlign: "center" }}>
                      <button
                        className="op-btn op-btn--ghost op-btn--sm"
                        style={{ padding: "2px 6px", color: "var(--op-badge-red)" }}
                        onClick={() => onRemove(c.contactId)}
                        disabled={isRemoving}
                        title={t("actions.remove", "Remove")}
                      >
                        {t("actions.remove", "Remove")}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          {onAdd && !showAddForm && (
            <div className="op-py-3 op-border-t">
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowAddForm(true)}>
                + Add Contact
              </button>
            </div>
          )}
        </>
      )}

      {showAddForm && (
        <div className="op-contact-role-form">
          <div className="op-contact-role-form__grid">
            <div className="op-contact-role-form__group">
              <label className="op-contact-role-form__label op-form-label">Contact Name</label>
              <input
                className="op-input op-contact-role-form__input"
                placeholder="Contact name"
                value={newContactName}
                onChange={e => setNewContactName(e.target.value)}
              />
            </div>
            <div className="op-contact-role-form__group">
              <label className="op-contact-role-form__label op-form-label">Contact ID</label>
              <input
                className="op-input op-contact-role-form__input"
                placeholder="Contact ID (UUID)"
                value={newContactId}
                onChange={e => setNewContactId(e.target.value)}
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
              {CONTACT_ROLES.map(r => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>
          <div className="op-contact-role-form__actions">
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowAddForm(false)}>Cancel</button>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={handleAdd}
              disabled={!newContactId.trim() || isAdding}
            >
              {isAdding ? "Adding…" : "Add"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
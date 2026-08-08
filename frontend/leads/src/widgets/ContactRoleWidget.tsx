import React from "react";
import { useTranslation } from "react-i18next";
import { ContactRoleTable } from "../components/ContactRoleTable";
import type { ContactRoleEntry } from "../components/ContactRoleTable";

interface ContactRoleData {
  contacts?: ContactRoleEntry[];
}

export function ContactRoleWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as ContactRoleData | null;
  const contacts = d?.contacts ?? (Array.isArray(data) ? (data as ContactRoleEntry[]) : []);

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("leads.failedToLoadContactRoles", "Failed to load contact roles")}</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("leads.contactRoles", "Contact Roles")}</div>
      <ContactRoleTable contacts={contacts} isLoading={isLoading} />
    </div>
  );
}

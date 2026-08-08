import React from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useVendorContacts } from "../../hooks";

export default function VendorContacts() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { data, isLoading } = useVendorContacts(id!);

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "2rem auto", display: "block" }} />;

  const contacts: Record<string, unknown>[] =
    ((data as Record<string, unknown> | undefined)?.contacts as Record<string, unknown>[] | undefined)
    ?? (Array.isArray(data) ? data : []);

  return (
    <div className="op-section-card">
      <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
        <h3 className="op-section-card__title op-m-0">{t("vendors.contacts", "Vendor Contacts")}</h3>
        <span className="op-text-sm op-text-muted">
          {contacts.length} {t("vendors.contactCount", "contact")}{contacts.length !== 1 ? "s" : ""}
        </span>
      </div>
      {contacts.length === 0 ? (
        <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
          {t("vendors.noContacts", "No contacts for this vendor")}
        </div>
      ) : (
        <div className="op-section-card__body" style={{ padding: 0 }}>
          {contacts.map(c => (
            <div
              key={String(c["id"])}
              className="op-inline op-inline--align-center op-inline--gap-md op-px-lg op-py-md op-border-b op-last:op-border-0"
            >
              <div className="op-w-9 op-h-9 op-rounded-full op-bg-accent-lt op-inline op-inline--align-center op-inline--justify-center op-font-semibold op-text-accent op-text-sm op-flex-shrink-0">
                {String(c["name"] ?? "?").charAt(0).toUpperCase()}
              </div>
              <div className="op-flex-1 op-min-w-0">
                <div className="op-font-semibold op-text-sm">{String(c["name"] ?? "—")}</div>
                <div className="op-text-xs op-text-muted">
                  {[c["role"], c["email"]].filter(Boolean).map(v => String(v)).join(" · ")}
                </div>
              </div>
              {Boolean(c["phone"]) && (
                <div className="op-text-sm op-text-muted">
                  {String(c["phone"])}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
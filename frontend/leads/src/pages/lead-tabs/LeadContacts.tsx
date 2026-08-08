import React from "react";
import { useParams } from "react-router-dom";
import { useLead } from "../../hooks";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";

export default function LeadContacts() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: lead, isLoading } = useLead(idSafe);

  if (isLoading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "8rem" }}>
        <div className="op-spinner op-spinner--md" />
      </div>
    );
  }

  if (!lead) return <div className="op-alert op-alert--danger">Lead not found</div>;

  const leadRec = lead as Record<string, unknown>;
  const crmContactId = String(leadRec.crmContactId ?? leadRec.contactId ?? "");

  return (
    <div className="op-section">
      <h3 className="op-section__title">
        Primary Contact
        {crmContactId && (
          <CrossModuleLink
            module="contact"
            id={crmContactId}
            label={String(leadRec.contactName ?? crmContactId)}
          />
        )}
      </h3>
      {leadRec.contactName ? (
        <div className="op-field-grid">
          {(
            [
              ["Name", leadRec.contactName],
              ["Email", (leadRec as Record<string, unknown>).contactEmail ?? (leadRec as Record<string, unknown>).email],
              ["Phone", (leadRec as Record<string, unknown>).contactPhone ?? (leadRec as Record<string, unknown>).phone],
              ["Job Title", (leadRec as Record<string, unknown>).jobTitle],
            ] as Array<[string, unknown]>
          ).map(([label, value]) => (
            <div className="op-field" key={String(label)}>
              <span className="op-field__label">{label}</span>
              <span className={`op-field__value ${!value ? "op-text-tertiary" : ""}`}>
                {value ? String(value) : "—"}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="op-text-center op-text-tertiary op-text-sm" style={{ padding: "var(--op-space-6)" }}>
          No contact information available
        </p>
      )}
    </div>
  );
}

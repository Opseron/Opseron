import React from "react";
import { useParams } from "react-router-dom";
import {
  useOpportunityContacts,
  useAddOpportunityContact,
  useRemoveOpportunityContact,
} from "../../hooks";
import { ContactRoleTable } from "../../components/ContactRoleTable";
import type { ContactRoleEntry } from "../../components/ContactRoleTable";

export default function OpportunityContacts() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: contactsRaw, isLoading } = useOpportunityContacts(idSafe);
  const addContact = useAddOpportunityContact(idSafe);
  const removeContact = useRemoveOpportunityContact(idSafe);

  const contacts: ContactRoleEntry[] = Array.isArray(contactsRaw) ? contactsRaw : [];

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">Contact Roles</span>
        <span style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
          Contacts involved in this deal and their roles
        </span>
      </div>
      <div className="op-section-card__body" style={{ padding: 0 }}>
        <ContactRoleTable
          contacts={contacts}
          isLoading={isLoading}
          onAdd={(contactId, role) => addContact.mutate({ contactId, role })}
          onRemove={(contactId) => removeContact.mutate(contactId)}
          isAdding={addContact.isPending}
          isRemoving={removeContact.isPending}
        />
      </div>
    </div>
  );
}

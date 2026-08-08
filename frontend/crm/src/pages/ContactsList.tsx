import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import {
  useListCrmContacts,
  getListCrmContactsQueryKey,
  useCreateCrmContact,
  useDeleteCrmContact,
} from "@workspace/api-client-react";
import type { CrmContact } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { Users, Trash2, Search } from "lucide-react";
import SidePanel from "@shared/components/SidePanel";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { Pagination } from "@shared/components/Pagination";
import { CsvImportPanel } from "../components/CsvImportPanel";

const EMPTY_FORM = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  jobTitle: "",
  relationshipType: "customer" as const,
};

function mapRelationshipForApi(rt: string): "primary" | "secondary" | "billing" | "technical" | "executive" {
  switch (rt) {
    case "customer": return "primary";
    case "partner": return "secondary";
    case "prospect": return "technical";
    default: return "executive";
  }
}

export default function ContactsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const presetAccountId = searchParams.get("accountId");
  const isNewIntent = /\/contacts\/new\/?$/.test(location.pathname);

  const { data: contacts, isLoading, refetch } = useListCrmContacts();
  const createContact = useCreateCrmContact();
  const deleteContact = useDeleteCrmContact({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListCrmContactsQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(isNewIntent);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [showImport, setShowImport] = useState(false);

  const contactList = Array.isArray(contacts)
    ? (contacts as CrmContact[])
    : ((contacts as { data?: CrmContact[]; items?: CrmContact[] } | undefined)?.data
      ?? (contacts as { data?: CrmContact[]; items?: CrmContact[] } | undefined)?.items
      ?? []);

  const filtered = contactList.filter(c => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      c.firstName?.toLowerCase().includes(q) ||
      c.lastName?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.jobTitle?.toLowerCase().includes(q)
    );
  });

  const totalPages = Math.ceil(filtered.length / pageSize);
  const paginatedData = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleSelectAll = (checked: boolean) => {
    setSelectedRows(checked ? new Set(paginatedData.map(c => c.id)) : new Set());
  };

  const handleSelectRow = (id: string, checked: boolean) => {
    const next = new Set(selectedRows);
    if (checked) next.add(id); else next.delete(id);
    setSelectedRows(next);
  };

  const handleBulkDelete = () => {
    if (!confirm(`Delete ${selectedRows.size} contact(s)?`)) return;
    Promise.all(Array.from(selectedRows).map(id => deleteContact.mutateAsync({ id })))
      .then(() => {
        setSelectedRows(new Set());
        void qc.invalidateQueries({ queryKey: getListCrmContactsQueryKey() });
      })
      .catch(() => {});
  };

  const columns: Column<CrmContact>[] = [
    {
      key: "select",
      header: (
        <input
          type="checkbox"
          checked={paginatedData.length > 0 && selectedRows.size === paginatedData.length}
          onChange={e => handleSelectAll(e.target.checked)}
          aria-label="Select all"
        />
      ) as unknown as string,
      width: "40px",
      render: (_, row) => (
        <input
          type="checkbox"
          checked={selectedRows.has(row.id)}
          onChange={e => { e.stopPropagation(); handleSelectRow(row.id, e.target.checked); }}
          onClick={e => e.stopPropagation()}
          aria-label={`Select ${row.firstName} ${row.lastName}`}
        />
      ),
    },
    { key: "firstName", header: t("crm.contactsFieldsFirstName", "First Name"), width: "130px" },
    { key: "lastName", header: t("crm.contactsFieldsLastName", "Last Name"), width: "130px" },
    { key: "email", header: t("crm.contactsFieldsEmail", "Email") },
    { key: "phone", header: t("crm.contactsFieldsPhone", "Phone"), width: "140px" },
    { key: "jobTitle", header: t("crm.contactsFieldsJobTitle", "Job Title") },
    {
      key: "relationshipType",
      header: t("crm.contactsFieldsRelationshipType", "Type"),
      width: "110px",
      render: (v) => <span className="op-badge">{v as string}</span>,
    },
    {
      key: "id",
      header: t("common.actions", "Actions"),
      width: "160px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => setSelectedContactId(row.id)}
          >
            {t("common.view", "View")}
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => {
              if (confirm(t("crm.contactsConfirmDelete", "Delete contact {{name}}?", { name: `${row.firstName} ${row.lastName}`.trim() }))) {
                deleteContact.mutate({ id: row.id });
              }
            }}
          >
            {t("common.delete", "Delete")}
          </button>
        </div>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      firstName: form.firstName,
      lastName: form.lastName,
      jobTitle: form.jobTitle || undefined,
      phone: form.phone || undefined,
      relationshipType: mapRelationshipForApi(form.relationshipType),
    };
    if (form.email.trim()) payload.email = form.email.trim();

    createContact.mutate(payload, {
      async onSuccess(created) {
        setShowForm(false);
        setForm(EMPTY_FORM);
        await qc.invalidateQueries({ queryKey: getListCrmContactsQueryKey() });
        const cid =
          created && typeof created === "object" && "id" in created
            ? String((created as { id: string }).id)
            : "";
        if (presetAccountId && cid) {
          try {
            await customFetch(`/api/crm/contacts/${cid}/accounts`, {
              method: "POST",
              body: JSON.stringify({ accountId: presetAccountId, relationshipType: "primary" }),
            });
          } catch {
            /* non-fatal */
          }
        }
        if (presetAccountId) navigate(`/crm/accounts/${presetAccountId}`);
        else if (cid) navigate(`/crm/contacts/${cid}`);
      },
    });
  }

  const selectedContact = contactList.find(c => c.id === selectedContactId) ?? null;

  return (
    <ListPageLayout
      title={t("crm.contacts", "Contacts")}
      subtitle={t("crm.contactsSubtitle", "Manage individual contacts linked to CRM accounts")}
      icon={Users}
      onCreateNew={() => setShowForm(!showForm)}
      createButtonLabel={t("crm.newContact", "New Contact")}
      isLoading={isLoading}
      showEmptyState={contactList.length === 0 && !showForm}
      emptyState={{
        icon: Users,
        title: t("crm.noContacts", "No contacts found"),
        description: t("crm.noContactsDesc", "Add your first contact to get started"),
        actions: (
          <button
            onClick={() => setShowForm(true)}
            style={{
              height: "2rem", background: "var(--op-accent)", color: "var(--op-white)",
              border: "none", borderRadius: "4px", fontSize: "0.8125rem",
              padding: "0 1rem", cursor: "pointer", fontWeight: 600,
            }}
          >
            + {t("crm.newContact", "New Contact")}
          </button>
        ),
      }}
    >
      {/* Search + bulk toolbar */}
      <div className="op-toolbar">
        <div className="op-search-wrap">
          <Search size={13} strokeWidth={2} className="op-search-icon" />
          <input
            className="op-search-input"
            placeholder={t("common.search", "Search contacts…")}
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            aria-label="Search contacts"
          />
        </div>
        <div className="op-bulk-actions">
          {selectedRows.size > 0 && (
            <button className="op-btn op-btn--danger" onClick={handleBulkDelete}>
              <Trash2 size={13} />
              {t("actions.deleteSelected", "Delete")} ({selectedRows.size})
            </button>
          )}
          <button
            className="op-btn op-btn--primary op-btn--sm"
            style={{ background: "var(--op-gray-100)", color: "var(--op-secondary)", border: "1px solid var(--op-border)" }}
            onClick={() => setShowImport(true)}
          >
            ↑ {t("crm.importCsv", "Import CSV")}
          </button>
          <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
            {filtered.length} {t("crm.contacts", "contacts")}
          </span>
        </div>
      </div>

      {showForm && (
        <form style={{ padding: "1rem", borderBottom: "1px solid var(--op-border)" }} onSubmit={handleSubmit}>
          <div className="op-grid--2" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("crm.contactsFieldsFirstName", "First Name")} *
              </label>
              <input
                style={{ width: "100%", height: "2rem", border: "1px solid var(--op-border)", borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem" }}
                value={form.firstName}
                onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))}
                required
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("crm.contactsFieldsLastName", "Last Name")} *
              </label>
              <input
                style={{ width: "100%", height: "2rem", border: "1px solid var(--op-border)", borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem" }}
                value={form.lastName}
                onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))}
                required
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("crm.contactsFieldsEmail", "Email")} *
              </label>
              <input
                type="email"
                style={{ width: "100%", height: "2rem", border: "1px solid var(--op-border)", borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem" }}
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                required
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("crm.contactsFieldsPhone", "Phone")}
              </label>
              <input
                type="tel"
                style={{ width: "100%", height: "2rem", border: "1px solid var(--op-border)", borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem" }}
                value={form.phone}
                onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("crm.contactsFieldsJobTitle", "Job Title")}
              </label>
              <input
                style={{ width: "100%", height: "2rem", border: "1px solid var(--op-border)", borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem" }}
                value={form.jobTitle}
                onChange={e => setForm(f => ({ ...f, jobTitle: e.target.value }))}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("crm.contactsFieldsRelationshipType", "Relationship Type")}
              </label>
              <select
                style={{ width: "100%", height: "2rem", border: "1px solid var(--op-border)", borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem" }}
                value={form.relationshipType}
                onChange={e => setForm(f => ({ ...f, relationshipType: e.target.value as typeof form.relationshipType }))}
              >
                <option value="customer">{t("crm.contactsRelationshipCustomer", "Customer")}</option>
                <option value="partner">{t("crm.contactsRelationshipPartner", "Partner")}</option>
                <option value="prospect">{t("crm.contactsRelationshipProspect", "Prospect")}</option>
                <option value="other">{t("crm.contactsRelationshipOther", "Other")}</option>
              </select>
            </div>
          </div>
          <div style={{ marginTop: "1rem", display: "flex", gap: "0.5rem" }}>
            <button
              type="submit"
              disabled={createContact.isPending}
              style={{
                height: "2rem", background: createContact.isPending ? "var(--op-border)" : "var(--op-accent)",
                color: "var(--op-white)", border: "none", borderRadius: "4px",
                fontSize: "0.8125rem", padding: "0 1rem",
                cursor: createContact.isPending ? "not-allowed" : "pointer", fontWeight: 600,
              }}
            >
              {createContact.isPending ? t("common.saving", "Saving...") : t("common.save", "Save")}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              style={{
                height: "2rem", background: "var(--op-white)", color: "var(--op-text)",
                border: "1px solid var(--op-border)", borderRadius: "4px",
                fontSize: "0.8125rem", padding: "0 1rem", cursor: "pointer", fontWeight: 600,
              }}
            >
              {t("common.cancel", "Cancel")}
            </button>
          </div>
        </form>
      )}

      <DataTable<CrmContact>
        columns={columns}
        data={paginatedData}
        loading={isLoading}
        emptyMessage={t("crm.contactsEmpty", "No contacts found. Add your first contact above.")}
      />

      {/* Pagination */}
      {totalPages > 1 && (
        <Pagination
          total={filtered.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={size => { setPageSize(size); setPage(1); }}
        />
      )}

      {/* Contact SidePanel */}
      <SidePanel
        open={!!selectedContact}
        onClose={() => setSelectedContactId(null)}
        width={480}
        title={selectedContact ? `${selectedContact.firstName} ${selectedContact.lastName}`.trim() : t("crm.contacts", "Contact")}
      >
        {selectedContact && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <a href={`/crm/contacts/${selectedContact.id}`} style={{ color: "var(--op-accent)", fontSize: "0.8125rem" }}>
              {t("crm.viewFullDetails", "View Full Details →")}
            </a>
            <div className="op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600 }}>{t("crm.contactsFieldsEmail", "Email")}</div>
                <div style={{ fontSize: "0.875rem" }}>{selectedContact.email || "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600 }}>{t("crm.contactsFieldsPhone", "Phone")}</div>
                <div style={{ fontSize: "0.875rem" }}>{selectedContact.phone || "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600 }}>{t("crm.contactsFieldsJobTitle", "Job Title")}</div>
                <div style={{ fontSize: "0.875rem" }}>{selectedContact.jobTitle || "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600 }}>{t("crm.contactsFieldsRelationshipType", "Type")}</div>
                <span className="op-badge">{selectedContact.relationshipType}</span>
              </div>
            </div>
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/crm/contacts/${selectedContact.id}`)}>
                {t("actions.viewDetails", "Open Full Page")}
              </button>
            </div>
          </div>
        )}
      </SidePanel>

      {/* CSV Import Panel */}
      <CsvImportPanel
        open={showImport}
        onClose={() => setShowImport(false)}
        importType="contacts"
        onSuccess={() => {
          setShowImport(false);
          void refetch();
        }}
      />
    </ListPageLayout>
  );
}


import React, { useState } from "react";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  useListCrmActivities,
  getListCrmActivitiesQueryKey,
  useCreateCrmActivity,
  useUpdateCrmActivity,
  useDeleteCrmActivity,
  crmContactsKeys,
} from "@workspace/api-client-react";
import type { CrmActivity } from "@workspace/api-client-react";
import { RecordDetailShell } from "@shared/components/RecordDetailShell";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";
import { FilePreviewModal } from "@shared/components/files/FilePreviewModal";
import { FileVersionsModal } from "@shared/components/files/FileVersionsModal";
import { EngagementScoreBadge } from "../components/EngagementScoreBadge";
import { GdprConsentPanel } from "../components/GdprConsentPanel";
import {
  useCrmContact,
  useCrmContactEngagement,
  useCrmContactFiles,
  useUpdateCrmContact,
  useDeleteCrmContact,
} from "../hooks";

// ── Types ──────────────────────────────────────────────────────────────────────

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmtDate(d?: string) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

const ACTIVITY_ICONS: Record<string, string> = { call: "", email: "", meeting: "", task: "", note: "" };
const STATUS_COLORS: Record<string, string> = { planned: "var(--op-accent)", done: "var(--op-success)", cancelled: "var(--op-danger)" };
const EMPTY_FORM = { activityType: "call" as const, subject: "", description: "", dueDate: "", assignedToUserId: "", status: "planned" as const };

// ── Tab: Overview ──────────────────────────────────────────────────────────────

export function ContactOverviewTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const { data: engagement } = useCrmContactEngagement(id ?? "");
  const engagementData = (engagement as {
    score?: number;
    emailOpens?: number;
    emailClicks?: number;
    meetingsAttended?: number;
    lastContacted?: string;
  } | undefined);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {engagementData && (
        <div className="op-section-card">
          <div className="op-section-card__header">
            <h3 className="op-section-card__title">{t("crm.engagementStats", "Engagement Stats")}</h3>
            <EngagementScoreBadge
              score={engagementData.score ?? 0}
              showBreakdown
              breakdown={{
                emailOpens: engagementData.emailOpens,
                emailClicks: engagementData.emailClicks,
                meetingsAttended: engagementData.meetingsAttended,
              }}
            />
          </div>
          <div className="op-section-card__body">
            <div className="op-stats-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
              {[
                { label: t("crm.emailOpens", "Email Opens"),   value: engagementData.emailOpens ?? 0 },
                { label: t("crm.emailClicks", "Email Clicks"), value: engagementData.emailClicks ?? 0 },
                { label: t("crm.meetings", "Meetings"),        value: engagementData.meetingsAttended ?? 0 },
              ].map(stat => (
                <div key={stat.label} className="op-stat-card" style={{ cursor: "default", textAlign: "center" }}>
                  <div className="op-stat-card__value" style={{ fontSize: "1.25rem" }}>{stat.value}</div>
                  <div className="op-stat-card__label">{stat.label}</div>
                </div>
              ))}
            </div>
            {engagementData.lastContacted && (
              <div style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginTop: "0.75rem" }}>
                {t("crm.lastContacted", "Last contacted")}: {fmtDate(engagementData.lastContacted)}
              </div>
            )}
          </div>
        </div>
      )}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("crm.gdprConsent", "GDPR Consent")}</h3>
        </div>
        <div className="op-section-card__body">
          <GdprConsentPanel contactId={id!} />
        </div>
      </div>
    </div>
  );
}

// ── Tab: Accounts ──────────────────────────────────────────────────────────────

export function ContactAccountsTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const { data: contact, isLoading } = useCrmContact(id ?? "");
  const contactData = (contact as {
    accountId?: string;
    accountName?: string;
    name?: string;
    firstName?: string;
    lastName?: string;
    title?: string;
    department?: string;
  } | undefined);

  if (isLoading) {
    return <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {[1].map(i => <div key={i} style={{ height: 52, background: "var(--op-bg)", borderRadius: 6 }} />)}
    </div>;
  }

  if (!contactData?.accountId) {
    return (
      <div className="op-section-card" style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)" }}>
        <div style={{ fontWeight: 600 }}>{t("crm.noAccountsLinked", "No accounts linked to this contact")}</div>
      </div>
    );
  }

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("crm.linkedAccounts", "Linked Accounts")}</span>
      </div>
      <div style={{ padding: "10px 16px" }}>
        <CrossModuleLink
          module="account"
          id={contactData.accountId}
          label={contactData.accountName ?? contactData.accountId}
        />
      </div>
    </div>
  );
}

// ── Tab: Activities ────────────────────────────────────────────────────────────

export function ContactActivitiesTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const queryParams = { entityType: "contact", entityId: id! };
  const { data: activities, isLoading } = useListCrmActivities(queryParams);
  const createActivity = useCreateCrmActivity({ onSuccess: () => qc.invalidateQueries({ queryKey: getListCrmActivitiesQueryKey(queryParams) }) });
  const updateActivity = useUpdateCrmActivity({ onSuccess: () => qc.invalidateQueries({ queryKey: getListCrmActivitiesQueryKey(queryParams) }) });
  const deleteActivity = useDeleteCrmActivity({ onSuccess: () => qc.invalidateQueries({ queryKey: getListCrmActivitiesQueryKey(queryParams) }) });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const sorted = [...(Array.isArray(activities) ? activities as CrmActivity[] : [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createActivity.mutate(
      { data: { ...form, entityType: "contact", entityId: id!, dueDate: form.dueDate || undefined, description: form.description || undefined } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "1rem" }}>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>+ {t("crm.logActivity", "Log Activity")}</button>
      </div>
      {showForm && (
          <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "1rem" }}>
          <div className="op-form-row">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.type", "Type")}</label>
              <select className="op-select" value={form.activityType} onChange={e => setForm(f => ({ ...f, activityType: e.target.value as typeof form.activityType }))}>
                {["call","email","meeting","task","note"].map(type => <option key={type} value={type}>{type.charAt(0).toUpperCase() + type.slice(1)}</option>)}
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.subject", "Subject")}</label>
              <input className="op-input" value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.dueDate", "Due Date")}</label>
              <input className="op-input" type="datetime-local" value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.assignedTo", "Assigned To (User ID)")}</label>
              <input className="op-input" value={form.assignedToUserId} onChange={e => setForm(f => ({ ...f, assignedToUserId: e.target.value }))} required />
            </div>
            <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-field__label">{t("common.description", "Description")}</label>
              <textarea className="op-input" rows={3} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createActivity.isPending}>{createActivity.isPending ? t("common.saving", "Saving…") : t("common.save", "Save")}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("common.cancel", "Cancel")}</button>
          </div>
        </form>
      )}
      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[1,2,3].map(i => <div key={i} style={{ height: 72, background: "var(--op-bg)", borderRadius: 6 }} />)}
        </div>
      ) : sorted.length === 0 ? (
        <div className="op-section-card" style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)" }}>
          <div style={{ fontSize: "2rem", marginBottom: 8 }}></div>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{t("crm.noActivitiesYet", "No activities yet")}</div>
        </div>
      ) : (
        <div style={{ position: "relative", paddingLeft: "2rem" }}>
          <div style={{ position: "absolute", left: "0.75rem", top: 0, bottom: 0, width: "2px", background: "var(--op-border-light)" }} />
          {sorted.map(activity => (
            <div key={activity.id} style={{ position: "relative", marginBottom: "1.25rem" }}>
              <div style={{ position: "absolute", left: "-1.75rem", top: "0.25rem", width: "1.5rem", height: "1.5rem", borderRadius: "50%", background: "var(--op-white)", border: "2px solid var(--op-gray-200)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.75rem" }}>
                {ACTIVITY_ICONS[activity.activityType] ?? "•"}
              </div>
              <div className="op-section-card" style={{ padding: "1rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <span style={{ fontWeight: 600 }}>{activity.subject}</span>
                    <span className="op-badge" style={{ marginLeft: "0.5rem", fontSize: "0.7rem" }}>{activity.activityType}</span>
                    <span className="op-badge" style={{ marginLeft: "0.25rem", fontSize: "0.7rem", background: (STATUS_COLORS[activity.status] ?? "var(--op-muted)") + "20", color: STATUS_COLORS[activity.status] ?? "var(--op-muted)" }}>{activity.status}</span>
                  </div>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    {activity.status === "planned" && (
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => updateActivity.mutate({ id: activity.id, data: { status: "done" } })}>{t("crm.markDone", "Mark Done")}</button>
                    )}
                    <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => deleteActivity.mutate({ id: activity.id })}>{t("common.delete", "Delete")}</button>
                  </div>
                </div>
                {activity.description && <p style={{ margin: "0.5rem 0 0", color: "var(--op-muted)", fontSize: "0.875rem" }}>{activity.description}</p>}
                <div style={{ marginTop: "0.5rem", fontSize: "0.75rem", color: "var(--op-muted)", display: "flex", gap: "1rem" }}>
                  {activity.dueDate && <span>Due: {new Date(activity.dueDate).toLocaleString()}</span>}
                  <span>Created: {new Date(activity.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Tab: Files ─────────────────────────────────────────────────────────────────

export function ContactFilesTab() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const { data, isLoading } = useCrmContactFiles(id ?? "");
  const files = Array.isArray(data) ? data : (data as { items?: unknown[] } | undefined)?.items ?? [];
  const [previewFile, setPreviewFile] = useState<{ id: string; fileName: string; mimeType?: string | null; sizeBytes?: number | null; latestVersion?: number | null } | null>(null);
  const [versionsFor, setVersionsFor] = useState<{ fileId: string; fileName: string; latestVersion: number } | null>(null);

  if (isLoading) return <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{[1,2,3].map(i => <div key={i} style={{ height: 48, background: "var(--op-bg)", borderRadius: 6 }} />)}</div>;

  if (files.length === 0) return (
    <div className="op-section-card" style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)" }}>
      <div style={{ fontSize: "2rem", marginBottom: 8 }}></div>
      <div style={{ fontWeight: 600 }}>{t("common.noFilesAttached", "No files attached")}</div>
    </div>
  );

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      {files.map((f, i) => (
        <div key={f.id} style={{ display: "flex", alignItems: "center", gap: "0.75rem", padding: "0.75rem 1rem", borderBottom: i < files.length - 1 ? "1px solid var(--op-gray-100)" : "none" }}>
          <span style={{ fontSize: "1.25rem" }}></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{ fontWeight: 500, fontSize: "0.875rem", cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              onClick={() => setPreviewFile({ id: String(f.id), fileName: String(f.fileName ?? f.name ?? ""), mimeType: f.mimeType as string | undefined, sizeBytes: f.sizeBytes != null ? Number(f.sizeBytes) : f.size != null ? Number(f.size) : null, latestVersion: f.latestVersion != null ? Number(f.latestVersion) : null })}
              title={String(f.fileName ?? f.name ?? "")}
            >
              {String(f.fileName ?? f.name ?? "")}
            </div>
            {(f.confirmedAt || f.uploadedAt || f.createdAt) && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{new Date(String(f.confirmedAt ?? f.uploadedAt ?? f.createdAt)).toLocaleDateString()}</div>}
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{(Number(f.sizeBytes ?? f.size ?? 0) / 1024).toFixed(1)} KB</span>
          <button
            type="button"
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => setVersionsFor({ fileId: String(f.id), fileName: String(f.fileName ?? f.name ?? ""), latestVersion: f.latestVersion != null ? Number(f.latestVersion) : 1 })}
            aria-label={t("common.files", "Version history")}
          >
            {t("common.files", "Files")}
          </button>
          <button
            type="button"
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => setPreviewFile({ id: String(f.id), fileName: String(f.fileName ?? f.name ?? ""), mimeType: f.mimeType as string | undefined, sizeBytes: f.sizeBytes != null ? Number(f.sizeBytes) : f.size != null ? Number(f.size) : null, latestVersion: f.latestVersion != null ? Number(f.latestVersion) : null })}
            aria-label={t("files.preview", "Preview")}
          >
            {t("files.preview", "Preview")}
          </button>
        </div>
      ))}
      <FilePreviewModal open={!!previewFile} file={previewFile} onClose={() => setPreviewFile(null)} />
      <FileVersionsModal
        open={!!versionsFor}
        fileId={versionsFor?.fileId ?? ""}
        fileName={versionsFor?.fileName ?? ""}
        latestVersion={versionsFor?.latestVersion ?? 1}
        onClose={() => setVersionsFor(null)}
      />
    </div>
  );
}

// ── ContactDetail shell ────────────────────────────────────────────────────────

export default function ContactDetail() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: contact, isLoading } = useCrmContact(id ?? "");
  const contactData = (contact as {
    name?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    title?: string;
    jobTitle?: string;
    department?: string;
    address?: string;
    language?: string;
    accountName?: string;
  } | undefined);

  const updateContact = useUpdateCrmContact();
  const deleteContact = useDeleteCrmContact({
    mutation: {
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: crmContactsKeys.all() });
        navigate("/crm/contacts");
      },
    },
  });

  const [editOpen, setEditOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="op-page">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[40, 100, 48, 300].map((h, i) => <div key={i} style={{ height: h, background: "var(--op-bg)", borderRadius: 8 }} />)}
        </div>
      </div>
    );
  }

  const displayName = contactData?.name ?? [contactData?.firstName, contactData?.lastName].filter(Boolean).join(" ") ?? id ?? "";
  const base = `/crm/contacts/${id}`;

  const tabs = [
    { id: "overview",    label: t("common.overview", "Overview"),       href: `${base}/overview` },
    { id: "accounts",    label: t("crm.accounts", "Accounts"),          href: `${base}/accounts` },
    { id: "activities",  label: t("crm.activities", "Activities"),      href: `${base}/activities` },
    { id: "files",       label: t("common.files", "Files"),             href: `${base}/files` },
  ];

  return (
    <>
      <RecordDetailShell
        breadcrumbs={[
          { label: t("nav.crm", "CRM"), href: "/crm" },
          { label: t("crm.contacts", "Contacts"), href: "/crm/contacts" },
          { label: displayName, href: base },
        ]}
        title={displayName}
        subtitle={[contactData?.title ?? contactData?.jobTitle, contactData?.department, contactData?.accountName].filter(Boolean).join(" · ")}
        actions={[
          { label: t("common.edit", "Edit"),             onClick: () => setEditOpen(true), variant: "secondary" },
          { label: t("crm.logActivity", "Log Activity"), onClick: () => setLogOpen(true), variant: "primary" },
          {
            label: t("common.delete", "Delete"),
            onClick: () => {
              if (confirm(t("crm.confirmDeleteContact", "Delete this contact?"))) deleteContact.mutate({ id: id ?? "" });
            },
            variant: "danger",
          },
        ]}
        tabs={tabs}
      >
        <Outlet />
      </RecordDetailShell>

      {editOpen && contactData && (
        <ContactEditModal
          contactId={id ?? ""}
          initial={contactData as Record<string, unknown>}
          onSave={(values) => { updateContact.mutate({ id: id ?? "", ...values }); setEditOpen(false); }}
          onClose={() => setEditOpen(false)}
        />
      )}
      {logOpen && (
        <LogActivityModal
          contactId={id ?? ""}
          onClose={() => setLogOpen(false)}
        />
      )}
    </>
  );
}

// ── Edit modal ─────────────────────────────────────────────────────────────────

interface ContactEditModalProps {
  contactId: string;
  initial: Record<string, unknown>;
  onSave: (values: Record<string, unknown>) => void;
  onClose: () => void;
}

function ContactEditModal({ contactId, initial, onSave, onClose }: ContactEditModalProps) {
  const { t } = useTranslation();
  const [values, setValues] = React.useState<Record<string, string>>({
    firstName: String(initial?.firstName ?? ""),
    lastName: String(initial?.lastName ?? ""),
    email: String(initial?.email ?? ""),
    phone: String(initial?.phone ?? ""),
    jobTitle: String(initial?.jobTitle ?? initial?.title ?? ""),
    department: String(initial?.department ?? ""),
    address: String(initial?.address ?? ""),
    language: String(initial?.language ?? ""),
  });

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((prev) => ({ ...prev, [key]: e.target.value }));

  const submit = () => {
    const payload: Record<string, unknown> = { ...values };
    if (payload.email === "") payload.email = null;
    if (payload.phone === "") payload.phone = null;
    if (payload.jobTitle === "") payload.jobTitle = null;
    if (payload.department === "") payload.department = null;
    if (payload.address === "") payload.address = null;
    if (payload.language === "") payload.language = null;
    onSave(payload);
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "8px 10px",
    border: "1px solid var(--op-border)",
    borderRadius: 6,
    background: "var(--op-bg)",
    color: "var(--op-text)",
    fontSize: 13,
  };

  const fields: Array<{ key: string; label: string; required?: boolean }> = [
    { key: "firstName", label: t("crm.firstName", "First Name"), required: true },
    { key: "lastName", label: t("crm.lastName", "Last Name"), required: true },
    { key: "email", label: t("common.email", "Email") },
    { key: "phone", label: t("common.phone", "Phone") },
    { key: "jobTitle", label: t("crm.jobTitle", "Job Title") },
    { key: "department", label: t("crm.department", "Department") },
    { key: "address", label: t("crm.address", "Address") },
    { key: "language", label: t("crm.language", "Language") },
  ];

  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
      onClick={onClose}
    >
      <div
        className="op-section-card"
        style={{ width: 460, maxWidth: "94vw", maxHeight: "88vh", overflow: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="op-section-card__header">
          <span className="op-section-card__title">{t("common.edit", "Edit")}</span>
          <button className="op-btn op-btn--ghost" onClick={onClose} aria-label={t("common.close", "Close")}>×</button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          {fields.map((field) => (
            <label key={field.key} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
              {field.label}
              <input style={inputStyle} value={values[field.key]} onChange={set(field.key)} />
            </label>
          ))}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button className="op-btn op-btn--ghost" onClick={onClose}>{t("common.cancel", "Cancel")}</button>
            <button className="op-btn op-btn--primary" onClick={submit} disabled={!values.firstName.trim() || !values.lastName.trim()}>
              {t("common.save", "Save")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Log Activity modal ─────────────────────────────────────────────────────────

interface LogActivityModalProps {
  contactId: string;
  onClose: () => void;
}

function LogActivityModal({ contactId, onClose }: LogActivityModalProps) {
  const { t } = useTranslation();
  const [verb, setVerb] = React.useState("call");
  const [context, setContext] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await import("@workspace/api-client-react").then((m) =>
        m.customFetch<{ id: string }>("/api/crm/activity-log", {
          method: "POST",
          body: JSON.stringify({
            entityType: "contact",
            entityId: contactId,
            verb: verb.trim() || "call",
            context: context.trim() ? { summary: context.trim() } : null,
          }),
        })
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "8px 10px",
    border: "1px solid var(--op-border)",
    borderRadius: 6,
    background: "var(--op-bg)",
    color: "var(--op-text)",
    fontSize: 13,
  };

  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
      onClick={onClose}
    >
      <div
        className="op-section-card"
        style={{ width: 420, maxWidth: "94vw" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="op-section-card__header">
          <span className="op-section-card__title">{t("crm.logActivity", "Log Activity")}</span>
          <button className="op-btn op-btn--ghost" onClick={onClose} aria-label={t("common.close", "Close")}>×</button>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.activityType", "Type")}
            <select style={inputStyle} value={verb} onChange={(e) => setVerb(e.target.value)}>
              <option value="call">Call</option>
              <option value="email">Email</option>
              <option value="meeting">Meeting</option>
              <option value="note">Note</option>
              <option value="task">Task</option>
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--op-secondary)" }}>
            {t("crm.activityDetails", "Details")}
            <textarea style={{ ...inputStyle, minHeight: 80, resize: "vertical" }} value={context} onChange={(e) => setContext(e.target.value)} />
          </label>
          {error && <span style={{ color: "var(--op-danger)", fontSize: 12 }}>{error}</span>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button className="op-btn op-btn--ghost" onClick={onClose} disabled={saving}>{t("common.cancel", "Cancel")}</button>
            <button className="op-btn op-btn--primary" onClick={() => void submit()} disabled={saving}>
              {saving ? t("common.saving", "Saving…") : t("common.save", "Save")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


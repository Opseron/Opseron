import React from "react";
import { useParams } from "react-router-dom";
import { format } from "date-fns";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

const HR_BASE = "/api/hr";

interface EmployeeDocument {
  id: string;
  title?: string | null;
  name?: string | null;
  documentType: string;
  fileId?: string | null;
  expiresAt?: string | null;
  reminderDaysBefore?: number | null;
  isVerified: boolean;
  createdAt: string;
}

const DOCUMENT_TYPES = ["contract", "passport", "id_card", "visa", "certificate", "diploma", "medical", "other"];

function docTitle(doc: EmployeeDocument): string {
  return (doc.title ?? doc.name ?? "Untitled document") as string;
}

function fmtDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return format(d, "MMM d, yyyy");
}

function expiryState(doc: EmployeeDocument): { label: string; className: string } | null {
  if (!doc.expiresAt) return null;
  const expiry = new Date(doc.expiresAt);
  if (Number.isNaN(expiry.getTime())) return null;
  const now = Date.now();
  const daysUntil = Math.ceil((expiry.getTime() - now) / (1000 * 60 * 60 * 24));
  if (daysUntil < 0) return { label: "Expired", className: "op-badge--danger" };
  const warnBefore = doc.reminderDaysBefore ?? 30;
  if (daysUntil <= warnBefore) return { label: `Expires in ${daysUntil}d`, className: "op-badge--warning" };
  return { label: `Expires ${fmtDate(doc.expiresAt)}`, className: "op-badge--neutral" };
}

export default function EmployeeDocuments() {
  const { id } = useParams<{ id: string }>();
  const [documents, setDocuments] = React.useState<EmployeeDocument[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);

  const [showForm, setShowForm] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [form, setForm] = React.useState({
    title: "",
    documentType: "contract",
    expiresAt: "",
  });

  const load = React.useCallback(() => {
    if (!id) return;
    setLoading(true);
    api.get(`${HR_BASE}/employees/${id}/documents`)
      .then(r => setDocuments(Array.isArray(r.data) ? r.data : []))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [id]);

  React.useEffect(() => { load(); }, [load]);

  if (loading) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;
  if (error) return <div className="op-alert op-alert--danger">Failed to load documents.</div>;

  async function handleAddDocument(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setSubmitting(true);
    try {
      await api.post(`${HR_BASE}/employees/${id}/documents`, {
        title: form.title,
        documentType: form.documentType,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
      });
      toast.success("Document added");
      setForm({ title: "", documentType: "contract", expiresAt: "" });
      setShowForm(false);
      load();
    } catch {
      toast.error("Failed to add document");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-5)" }}>
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">Contracts & Documents</span>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(!showForm)}>
            {showForm ? "Cancel" : "+ Add Document"}
          </button>
        </div>
        {showForm && (
          <form className="op-section-card__body" onSubmit={handleAddDocument} style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
            <div className="op-grid--2">
              <div className="op-form-group">
                <label className="op-form-label">Title</label>
                <input className="op-input" required value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Employment Contract" />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Document Type</label>
                <select className="op-select" value={form.documentType} onChange={e => setForm(f => ({ ...f, documentType: e.target.value }))}>
                  {DOCUMENT_TYPES.map(dt => (
                    <option key={dt} value={dt}>{dt.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="op-grid--2">
              <div className="op-form-group">
                <label className="op-form-label">Expiry Date</label>
                <input className="op-input" type="date" value={form.expiresAt} onChange={e => setForm(f => ({ ...f, expiresAt: e.target.value }))} />
              </div>
            </div>
            <div className="op-form-actions">
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={submitting}>
                {submitting ? "Adding…" : "Add Document"}
              </button>
            </div>
          </form>
        )}
      </div>

      {documents.length === 0 ? (
        <div className="op-section-card">
          <div className="op-section-card__body" style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-muted)" }}>
            No documents found.
          </div>
        </div>
      ) : (
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">Documents</span></div>
          <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
            {documents.map(doc => {
              const expiry = expiryState(doc);
              return (
                <div key={doc.id} className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "var(--op-space-2)" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 600 }}>{docTitle(doc)}</span>
                        <span className="op-badge op-badge--neutral" style={{ textTransform: "capitalize" }}>
                          {doc.documentType.replace(/_/g, " ")}
                        </span>
                        {doc.isVerified && <span className="op-badge op-badge--success">Verified</span>}
                      </div>
                      <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-secondary)", marginTop: "var(--op-space-1)" }}>
                        Added {fmtDate(doc.createdAt) ?? "—"}
                        {doc.fileId && <span> · File attached</span>}
                      </div>
                    </div>
                    {expiry && (
                      <span className={`op-badge ${expiry.className}`}>{expiry.label}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { PenSquare, Star, Trash2, Plus, AlertCircle, RefreshCw, Signature } from "lucide-react";
import {
  useEmailSignatures,
  useCreateEmailSignature,
  useUpdateEmailSignature,
  useDeleteEmailSignature,
} from "../hooks";
import type { EmailSignature } from "../api";

const EMPTY_FORM = { name: "", bodyHtml: "" };

export default function EmailSignaturesManager() {
  const { t } = useTranslation();
  const { data: rawSignatures, isLoading, isError, refetch } = useEmailSignatures();
  const createMutation = useCreateEmailSignature();
  const updateMutation = useUpdateEmailSignature();
  const deleteMutation = useDeleteEmailSignature();

  const signatures = ((rawSignatures ?? []) as unknown) as EmailSignature[] | undefined;
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const startCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const startEdit = (sig: EmailSignature) => {
    setEditingId(sig.id);
    setForm({ name: sig.name, bodyHtml: sig.bodyHtml ?? "" });
    setFormOpen(true);
  };

  const handleSave = () => {
    if (!form.name.trim()) return;
    if (editingId) {
      updateMutation.mutate({ id: editingId, name: form.name.trim(), bodyHtml: form.bodyHtml });
    } else {
      createMutation.mutate({ name: form.name.trim(), bodyHtml: form.bodyHtml });
    }
    setFormOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const handleSetDefault = (sig: EmailSignature) => {
    if (sig.isDefault) return;
    updateMutation.mutate({ id: sig.id, isDefault: true });
  };

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("crm.emailSignatures", "Email Signatures")}</h1>
          <p className="op-page-subtitle">Manage reusable signatures used when composing CRM emails</p>
        </div>
        {!isLoading && !isError && (
          <button className="op-btn op-btn--primary" onClick={startCreate}>
            <Plus size={16} /> {t("common.new", "New Signature")}
          </button>
        )}
      </div>

      {isError && (
        <div className="op-section-card" style={{ padding: "3rem 2rem", textAlign: "center" }}>
          <AlertCircle size={40} style={{ color: "var(--op-danger)", marginBottom: "1rem" }} />
          <p style={{ color: "var(--op-muted)", marginBottom: "1.5rem" }}>Failed to load email signatures</p>
          <button className="op-btn op-btn--primary" onClick={() => refetch()}>
            <RefreshCw size={16} /> Retry
          </button>
        </div>
      )}

      {formOpen && (
        <div className="op-section-card" style={{ padding: "1.25rem", marginBottom: "1.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "1rem" }}>
            <PenSquare size={16} style={{ color: "var(--op-accent)" }} />
            <span style={{ fontWeight: 600, color: "var(--op-text)" }}>
              {editingId ? t("common.edit", "Edit") : t("common.new", "New")} Signature
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
              <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--op-muted)" }}>Name</span>
              <input
                className="op-input"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Sales — Acme"
                aria-label="Signature name"
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
              <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--op-muted)" }}>
                HTML Body (tokens: {"{name}"}, {"{title}"}, {"{email}"}, {"{phone}"}, {"{company}"})
              </span>
              <textarea
                className="op-input"
                rows={5}
                value={form.bodyHtml}
                onChange={e => setForm(f => ({ ...f, bodyHtml: e.target.value }))}
                placeholder={'<div>John Doe<br/>Sales Manager</div>'}
                aria-label="Signature HTML"
              />
            </label>
            {form.bodyHtml && (
              <div>
                <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--op-muted)" }}>Preview</span>
                <div
                  className="op-section-card"
                  style={{ marginTop: "0.35rem", padding: "0.75rem", fontSize: "0.85rem" }}
                  dangerouslySetInnerHTML={{ __html: form.bodyHtml }}
                />
              </div>
            )}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "1rem" }}>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setFormOpen(false); setEditingId(null); }}>
              {t("common.cancel", "Cancel")}
            </button>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={handleSave}
              disabled={createMutation.isPending || updateMutation.isPending || !form.name.trim()}
            >
              {t("common.save", "Save")}
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {[1, 2, 3].map(i => (
            <div key={i} className="op-section-card" style={{ padding: "1rem 1.25rem" }}>
              <div className="op-skeleton" style={{ width: "40%", height: 16, marginBottom: 8 }} />
              <div className="op-skeleton" style={{ width: "70%", height: 12 }} />
            </div>
          ))}
        </div>
      ) : !signatures || signatures.length === 0 ? (
        <div className="op-section-card" style={{ padding: "3rem 2rem", textAlign: "center" }}>
          <Signature size={40} style={{ color: "var(--op-muted)", marginBottom: "1rem" }} />
          <p style={{ color: "var(--op-muted)" }}>
            No signatures yet. Create one to attach when composing CRM emails.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {signatures.map(sig => (
            <div key={sig.id} className="op-section-card" style={{ padding: "1rem 1.25rem" }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: "1rem" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.35rem" }}>
                    <span style={{ fontWeight: 600, color: "var(--op-text)" }}>{sig.name}</span>
                    {sig.isDefault && (
                      <span className="op-badge op-badge--neutral" style={{ fontSize: "0.7rem" }}>
                        Default
                      </span>
                    )}
                  </div>
                  {sig.bodyHtml && (
                    <div
                      style={{ fontSize: "0.82rem", color: "var(--op-muted)", overflow: "hidden", textOverflow: "ellipsis", maxHeight: 48 }}
                      dangerouslySetInnerHTML={{ __html: sig.bodyHtml }}
                    />
                  )}
                </div>
                <div style={{ display: "flex", gap: "0.35rem", flexShrink: 0 }}>
                  <button
                    className="op-btn op-btn--ghost op-btn--sm"
                    onClick={() => handleSetDefault(sig)}
                    disabled={sig.isDefault}
                    title={sig.isDefault ? "Already default" : "Set as default"}
                    aria-label="Set as default signature"
                    style={{ color: sig.isDefault ? "var(--op-accent)" : "var(--op-muted)" }}
                  >
                    <Star size={15} />
                  </button>
                  <button
                    className="op-btn op-btn--ghost op-btn--sm"
                    onClick={() => startEdit(sig)}
                    aria-label="Edit signature"
                  >
                    <PenSquare size={15} />
                  </button>
                  <button
                    className="op-btn op-btn--ghost op-btn--sm"
                    style={{ color: "var(--op-danger)" }}
                    onClick={() => { if (confirm("Delete this signature?")) deleteMutation.mutate(sig.id); }}
                    aria-label="Delete signature"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useQuoteTemplates, useDeleteQuoteTemplate } from "../hooks";
import QuoteTemplateCard, { QuoteTemplate } from "../components/QuoteTemplateCard";

const LAYOUTS = ["standard", "professional", "minimal", "custom"] as const;
type Layout = typeof LAYOUTS[number];

function SkeletonCard() {
  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      <div className="op-skeleton" style={{ height: "9rem", borderRadius: "var(--op-radius-lg) var(--op-radius-lg) 0 0" }} />
      <div style={{ padding: "0.75rem 1rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
        <div className="op-skeleton" style={{ height: "0.875rem", width: "60%", borderRadius: "4px" }} />
        <div className="op-skeleton" style={{ height: "1.25rem", width: "5rem", borderRadius: "999px" }} />
      </div>
    </div>
  );
}

export default function QuoteTemplateLibrary() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [layoutFilter, setLayoutFilter] = useState<Layout | "">("");
  const [deleteConfirm, setDeleteConfirm] = useState<QuoteTemplate | null>(null);

  const { data, isLoading } = useQuoteTemplates();
  const deleteTemplate = useDeleteQuoteTemplate();

  const templates: QuoteTemplate[] = useMemo(() => {
    const raw: QuoteTemplate[] = Array.isArray(data)
      ? data as QuoteTemplate[]
      : ((data as { items?: QuoteTemplate[] } | undefined)?.items
        ?? (data as { templates?: QuoteTemplate[] } | undefined)?.templates
        ?? (data as { data?: QuoteTemplate[] } | undefined)?.data
        ?? []);
    return raw.filter(t => {
      const matchesSearch = !search || t.name.toLowerCase().includes(search.toLowerCase());
      const matchesLayout = !layoutFilter || t.layout === layoutFilter;
      return matchesSearch && matchesLayout;
    });
  }, [data, search, layoutFilter]);

  function handleSelect(template: QuoteTemplate) {
    toast.success(`Template "${template.name}" selected`);
    navigate(`/quotations/new?templateId=${template.id}`);
  }

  function handleEdit(template: QuoteTemplate) {
    navigate(`/quotations/templates/${template.id}/edit`);
  }

  function handleDeleteConfirm() {
    if (!deleteConfirm) return;
    deleteTemplate.mutate(deleteConfirm.id, {
      onSuccess: () => setDeleteConfirm(null),
    });
  }

  const hasFilters = !!search || !!layoutFilter;

  return (
    <div className="op-page-container">
      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Quote Templates</h1>
          <p className="op-page-subtitle">
            {isLoading ? "Loading templates…" : `${templates.length} template${templates.length !== 1 ? "s" : ""}${hasFilters ? " matching filters" : ""}`}
          </p>
        </div>
        <div className="op-page-actions">
          <button className="op-btn op-btn--primary" onClick={() => navigate("/quotations/templates/new/edit")}>
            + New Template
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="op-filter-bar">
        <div className="op-filter-bar__search" style={{ flex: "0 1 20rem" }}>
          <input
            className="op-input"
            placeholder="Search templates…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select
          className="op-input"
          style={{ width: "11rem" }}
          value={layoutFilter}
          onChange={e => setLayoutFilter(e.target.value as Layout | "")}
        >
          <option value="">All Layouts</option>
          {LAYOUTS.map(l => (
            <option key={l} value={l} style={{ textTransform: "capitalize" }}>{l.charAt(0).toUpperCase() + l.slice(1)}</option>
          ))}
        </select>
        {hasFilters && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setSearch(""); setLayoutFilter(""); }}>
            Clear filters
          </button>
        )}
      </div>

      {/* Content */}
      {isLoading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1rem" }}>
          {[...Array(6)].map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : templates.length === 0 ? (
        <div className="op-section-card">
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M3 9h18M9 21V9" />
              </svg>
            </div>
            <p className="op-empty-state__title">
              {hasFilters ? "No templates match your filters" : "No quote templates yet"}
            </p>
            <p className="op-empty-state__description">
              {hasFilters
                ? "Try adjusting your search or layout filter."
                : "Create a template to speed up your quoting process with consistent branding and layout."}
            </p>
            {!hasFilters && (
              <button className="op-btn op-btn--primary" style={{ marginTop: "0.5rem" }} onClick={() => navigate("/quotations/templates/new/edit")}>
                Create your first template
              </button>
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1rem" }}>
          {templates.map(template => (
            <QuoteTemplateCard
              key={template.id}
              template={template}
              onSelect={handleSelect}
              onEdit={handleEdit}
              onDelete={t => setDeleteConfirm(t)}
            />
          ))}
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteConfirm && (
        <div className="op-modal-overlay" onClick={() => setDeleteConfirm(null)}>
          <div className="op-modal" onClick={e => e.stopPropagation()}>
            <div className="op-modal__header">
              <h2>Delete Template</h2>
              <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={() => setDeleteConfirm(null)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </button>
            </div>
            <div className="op-modal__body">
              <p style={{ fontSize: "0.875rem", color: "var(--op-text)" }}>
                Are you sure you want to delete <strong>{deleteConfirm.name}</strong>? This action cannot be undone.
              </p>
            </div>
            <div className="op-modal__footer">
              <button className="op-btn op-btn--ghost" onClick={() => setDeleteConfirm(null)}>Cancel</button>
              <button
                className="op-btn op-btn--destructive"
                onClick={handleDeleteConfirm}
                disabled={deleteTemplate.isPending}
              >
                {deleteTemplate.isPending ? "Deleting…" : "Delete Template"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

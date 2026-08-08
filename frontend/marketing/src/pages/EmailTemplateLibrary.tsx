import React, { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { X } from "lucide-react";

// ── Types ────────────────────────────────────────────────────────────────────

interface EmailTemplate {
  id: string;
  name: string;
  category: "newsletter" | "promotional" | "transactional" | "event" | string;
  thumbnailUrl?: string;
  isSystem?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

type Category = "all" | "newsletter" | "promotional" | "transactional" | "event";

// ── Constants ─────────────────────────────────────────────────────────────────

const CATEGORIES: { id: Category; label: string }[] = [
  { id: "all",           label: "All Templates" },
  { id: "newsletter",    label: "Newsletter"    },
  { id: "promotional",   label: "Promotional"   },
  { id: "transactional", label: "Transactional" },
  { id: "event",         label: "Event Invite"  },
];

const CATEGORY_COLORS: Record<string, { bg: string; text: string }> = {
  newsletter:    { bg: "var(--op-accent-lt)", text: "var(--op-accent)" },
  promotional:   { bg: "var(--op-success-bg)", text: "var(--op-success)" },
  transactional: { bg: "var(--op-warning-bg)", text: "var(--op-warning)" },
  event:         { bg: "var(--op-accent-lt)", text: "var(--op-chart-3)" },
};

function getCategoryStyle(cat: string) {
  return CATEGORY_COLORS[cat] ?? { bg: "var(--op-bg)", text: "var(--op-secondary)" };
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function Skeleton({ width = "100%", height = 16 }: { width?: string | number; height?: number }) {
  return (
    <div
      className="op-skeleton"
      style={{ width, height, borderRadius: 6, display: "inline-block" }}
    />
  );
}

function TemplateCardSkeleton() {
  return (
    <div
      className="op-section-card"
      style={{ overflow: "hidden", display: "flex", flexDirection: "column" }}
    >
      <Skeleton height={160} width="100%" />
      <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
        <Skeleton width="70%" height={14} />
        <Skeleton width="40%" height={12} />
        <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
          <Skeleton width={60} height={28} />
          <Skeleton width={60} height={28} />
          <Skeleton width={60} height={28} />
        </div>
      </div>
    </div>
  );
}

// ── Preview Modal ─────────────────────────────────────────────────────────────

function PreviewModal({
  template,
  onClose,
}: {
  template: EmailTemplate;
  onClose: () => void;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);

  const { data: previewHtml, isLoading } = useQuery<string>({
    queryKey: ["email-template-preview", template.id],
    queryFn: () =>
      api
        .get(`/api/marketing/email-templates/${template.id}/preview`)
        .then((r) => (typeof r.data === "string" ? r.data : r.data?.html ?? "")),
    staleTime: 60_000,
    retry: false,
  });

  // Close on Escape
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function handleOverlayClick(e: React.MouseEvent) {
    if (e.target === overlayRef.current) onClose();
  }

  const catStyle = getCategoryStyle(template.category);

  return (
    <div
      ref={overlayRef}
      onClick={handleOverlayClick}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        style={{
          background: "var(--op-surface)",
          borderRadius: 12,
          width: "100%",
          maxWidth: 720,
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid var(--op-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 15, color: "var(--op-text)" }}>
              {template.name}
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: "2px 8px",
                borderRadius: 99,
                background: catStyle.bg,
                color: catStyle.text,
                textTransform: "capitalize",
              }}
            >
              {template.category}
            </span>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--op-muted)",
              fontSize: 20,
              lineHeight: 1,
              padding: "2px 6px",
            }}
            aria-label="Close preview"
          >
            <X size={14} />
          </button>
        </div>

        {/* Preview body */}
        <div style={{ flex: 1, overflow: "auto", background: "var(--op-gray-100)", padding: 20 }}>
          {isLoading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Skeleton height={40} />
              <Skeleton height={120} />
              <Skeleton height={20} />
              <Skeleton height={20} width="80%" />
              <Skeleton height={40} width="40%" />
            </div>
          ) : previewHtml ? (
            <iframe
              srcDoc={previewHtml}
              title={`Preview: ${template.name}`}
              style={{
                width: "100%",
                minHeight: 480,
                border: "none",
                borderRadius: 6,
                background: "#fff",
              }}
              sandbox="allow-same-origin"
            />
          ) : (
            <div
              style={{
                minHeight: 300,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "#fff",
                borderRadius: 8,
                color: "var(--op-muted)",
                fontSize: 13,
              }}
            >
              No preview available for this template.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Template Card ─────────────────────────────────────────────────────────────

function TemplateCard({
  template,
  onPreview,
  onDuplicate,
  onDelete,
}: {
  template: EmailTemplate;
  onPreview: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const navigate = useNavigate();
  const catStyle = getCategoryStyle(template.category);
  const [hovered, setHovered] = useState(false);

  return (
    <div
      className="op-section-card"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        transition: "box-shadow 150ms",
        boxShadow: hovered ? "0 4px 16px rgba(0,0,0,0.12)" : undefined,
      }}
    >
      {/* Thumbnail */}
      <div
        style={{
          height: 160,
          background: template.thumbnailUrl ? `url(${template.thumbnailUrl}) center/cover` : "var(--op-bg)",
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {!template.thumbnailUrl && (
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--op-border-strong)"
            strokeWidth="1.5"
          >
            <rect x="2" y="4" width="20" height="16" rx="2" />
            <path d="M2 9h20M7 4v5" />
          </svg>
        )}
        {/* Hover overlay with preview button */}
        {hovered && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "rgba(0,0,0,0.35)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <button
              className="op-btn op-btn--secondary op-btn--sm"
              onClick={onPreview}
              style={{ background: "#fff", color: "var(--op-text)" }}
            >
              Preview
            </button>
          </div>
        )}
        {template.isSystem && (
          <span
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              fontSize: 10,
              fontWeight: 700,
              padding: "2px 6px",
              borderRadius: 99,
              background: "rgba(0,0,0,0.55)",
              color: "#fff",
              letterSpacing: "0.04em",
            }}
          >
            BUILT-IN
          </span>
        )}
      </div>

      {/* Card body */}
      <div style={{ padding: "14px 16px", flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontWeight: 600, fontSize: 13, color: "var(--op-text)", lineHeight: 1.3 }}>
          {template.name}
        </div>
        <div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: "2px 8px",
              borderRadius: 99,
              background: catStyle.bg,
              color: catStyle.text,
              textTransform: "capitalize",
            }}
          >
            {template.category}
          </span>
        </div>
        {template.updatedAt && (
          <div style={{ fontSize: 11, color: "var(--op-muted)" }}>
            Updated {new Date(template.updatedAt).toLocaleDateString()}
          </div>
        )}

        {/* Actions */}
        <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            style={{ flex: 1, minWidth: 60 }}
            onClick={() => navigate(`/marketing/templates/${template.id}/edit`)}
          >
            Edit
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={onPreview}
            title="Preview template"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={onDuplicate}
            title="Duplicate template"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          </button>
          {!template.isSystem && (
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={onDelete}
              title="Delete template"
              style={{ color: "var(--op-danger)" }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6M14 11v6" />
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function EmailTemplateLibrary() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [activeCategory, setActiveCategory] = useState<Category>("all");
  const [search, setSearch] = useState("");
  const [previewTemplate, setPreviewTemplate] = useState<EmailTemplate | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut: "/" focuses search, "N" opens new template
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "n" || e.key === "N") {
        navigate("/marketing/templates/new/edit");
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navigate]);

  const { data: templates, isLoading } = useQuery<EmailTemplate[]>({
    queryKey: ["email-templates"],
    queryFn: () =>
      api.get("/api/marketing/email-templates").then((r) =>
        Array.isArray(r.data) ? r.data : r.data?.templates ?? []
      ),
    staleTime: 30_000,
    retry: 1,
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) =>
      api.post(`/api/marketing/email-templates/${id}/duplicate`).then((r) => r.data),
    onSuccess: () => {
      toast.success("Template duplicated");
      qc.invalidateQueries({ queryKey: ["email-templates"] });
    },
    onError: () => toast.error("Failed to duplicate template"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      api.delete(`/api/marketing/email-templates/${id}`).then((r) => r.data),
    onMutate: async (id) => {
      // Optimistic update
      await qc.cancelQueries({ queryKey: ["email-templates"] });
      const prev = qc.getQueryData<EmailTemplate[]>(["email-templates"]);
      qc.setQueryData<EmailTemplate[]>(["email-templates"], (old) =>
        old ? old.filter((t) => t.id !== id) : []
      );
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["email-templates"], ctx.prev);
      toast.error("Failed to delete template");
    },
    onSuccess: () => {
      toast.success("Template deleted");
      qc.invalidateQueries({ queryKey: ["email-templates"] });
    },
  });

  function handleDelete(template: EmailTemplate) {
    if (!confirm(`Delete "${template.name}"? This cannot be undone.`)) return;
    deleteMutation.mutate(template.id);
  }

  const list = templates ?? [];

  const filtered = list.filter((t) => {
    const matchCat = activeCategory === "all" || t.category === activeCategory;
    const matchSearch =
      !search || t.name.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  // Category counts
  const counts: Record<string, number> = { all: list.length };
  for (const t of list) {
    counts[t.category] = (counts[t.category] ?? 0) + 1;
  }

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Email Templates</h1>
          <p className="op-page-subtitle">
            Browse, preview, and manage your email template library
          </p>
        </div>
        <div className="op-header-actions">
          <button
            className="op-btn op-btn--primary"
            onClick={() => navigate("/marketing/templates/new/edit")}
            title="New template (N)"
          >
            + New Template
          </button>
        </div>
      </div>

      {/* Search + Category filter bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          marginBottom: 20,
          flexWrap: "wrap",
        }}
      >
        {/* Search */}
        <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 320 }}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--op-muted)"
            strokeWidth="2"
            style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }}
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={searchRef}
            className="op-input"
            style={{ paddingLeft: 32 }}
            placeholder="Search templates… (/)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Category pills */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {CATEGORIES.map((cat) => {
            const isActive = activeCategory === cat.id;
            const count = counts[cat.id] ?? 0;
            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                style={{
                  padding: "5px 14px",
                  borderRadius: 99,
                  border: `1px solid ${isActive ? "var(--op-accent)" : "var(--op-border)"}`,
                  background: isActive ? "var(--op-accent)" : "var(--op-surface)",
                  color: isActive ? "#fff" : "var(--op-text)",
                  fontWeight: isActive ? 600 : 500,
                  fontSize: 12,
                  cursor: "pointer",
                  transition: "all 140ms",
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                {cat.label}
                {!isLoading && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      background: isActive ? "rgba(255,255,255,0.25)" : "var(--op-bg)",
                      color: isActive ? "#fff" : "var(--op-muted)",
                      borderRadius: 99,
                      padding: "1px 5px",
                      minWidth: 18,
                      textAlign: "center",
                    }}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Template grid */}
      {isLoading ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
            gap: 16,
          }}
        >
          {Array.from({ length: 8 }).map((_, i) => (
            <TemplateCardSkeleton key={i} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="op-section-card"
          style={{ padding: "64px 24px", textAlign: "center" }}
        >
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--op-accent)"
                strokeWidth="1.5"
              >
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="M2 9h20M7 4v5" />
              </svg>
            </div>
            <div className="op-empty-state__title">
              {search || activeCategory !== "all"
                ? "No templates match your filters"
                : "No templates yet"}
            </div>
            <div className="op-empty-state__description">
              {search || activeCategory !== "all"
                ? "Try adjusting your search or category filter."
                : "Create your first email template to get started."}
            </div>
            {!search && activeCategory === "all" && (
              <button
                className="op-btn op-btn--primary op-btn--sm"
                style={{ marginTop: 16 }}
                onClick={() => navigate("/marketing/templates/new/edit")}
              >
                + New Template
              </button>
            )}
            {(search || activeCategory !== "all") && (
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                style={{ marginTop: 16 }}
                onClick={() => {
                  setSearch("");
                  setActiveCategory("all");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
            gap: 16,
          }}
        >
          {filtered.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              onPreview={() => setPreviewTemplate(template)}
              onDuplicate={() => duplicateMutation.mutate(template.id)}
              onDelete={() => handleDelete(template)}
            />
          ))}
        </div>
      )}

      {/* Preview modal */}
      {previewTemplate && (
        <PreviewModal
          template={previewTemplate}
          onClose={() => setPreviewTemplate(null)}
        />
      )}
    </div>
  );
}

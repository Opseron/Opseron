import React, { useState } from "react";

export interface QuoteTemplate {
  id: string;
  name: string;
  layout: "standard" | "professional" | "minimal" | "custom";
  logoUrl?: string;
  primaryColor?: string;
  thumbnailUrl?: string;
  isDefault?: boolean;
  createdAt?: string;
  sections?: Array<{ type: string; label: string; visible: boolean }>;
}

interface QuoteTemplateCardProps {
  template: QuoteTemplate;
  onSelect?: (template: QuoteTemplate) => void;
  onEdit?: (template: QuoteTemplate) => void;
  onDelete?: (template: QuoteTemplate) => void;
}

const LAYOUT_LABELS: Record<string, string> = {
  standard: "Standard",
  professional: "Professional",
  minimal: "Minimal",
  custom: "Custom",
};

const LAYOUT_ICONS: Record<string, React.ReactNode> = {
  standard: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h18M9 21V9" />
    </svg>
  ),
  professional: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
      <line x1="12" y1="22.08" x2="12" y2="12" />
    </svg>
  ),
  minimal: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <line x1="3" y1="12" x2="21" y2="12" />
    </svg>
  ),
  custom: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5" />
      <line x1="12" y1="22" x2="12" y2="15.5" />
      <polyline points="22 8.5 12 15.5 2 8.5" />
    </svg>
  ),
};

function TemplateThumbnail({ template }: { template: QuoteTemplate }) {
  const accent = template.primaryColor ?? "var(--op-accent)";
  const sectionCount = Array.isArray(template.sections) ? template.sections.filter(s => s.visible).length : 0;

  if (template.thumbnailUrl) {
    return (
      <img
        src={template.thumbnailUrl}
        alt={template.name}
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
    );
  }

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: "linear-gradient(180deg, var(--op-bg) 0%, #fff 100%)",
        padding: "0.75rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.375rem",
        position: "relative",
      }}
    >
      {/* Header bar with brand color */}
      <div
        style={{
          height: "0.625rem",
          borderRadius: "3px",
          background: accent,
          width: "65%",
          boxShadow: `0 1px 3px ${accent}33`,
        }}
      />

      {/* Logo placeholder */}
      {template.layout !== "minimal" && (
        <div
          style={{
            height: "0.5rem",
            borderRadius: "2px",
            background: "var(--op-border)",
            width: "35%",
            marginBottom: "0.125rem",
          }}
        />
      )}

      {/* Content lines representing sections */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.25rem" }}>
        {Array.from({ length: Math.max(3, Math.min(sectionCount, 6)) }).map((_, i) => (
          <div
            key={i}
            style={{
              height: "0.25rem",
              borderRadius: "2px",
              background: i === 2 ? accent + "40" : "var(--op-border)",
              width: `${60 + (i % 3) * 10}%`,
              transition: "background 120ms",
            }}
          />
        ))}
      </div>

      {/* Table-like rows for line items section */}
      <div style={{ marginTop: "0.25rem", display: "flex", flexDirection: "column", gap: "0.15rem" }}>
        {[1, 2, 3].map(i => (
          <div key={i} style={{ display: "flex", gap: "0.2rem" }}>
            <div style={{ height: "0.25rem", borderRadius: "2px", background: "var(--op-border)", flex: 3 }} />
            <div style={{ height: "0.25rem", borderRadius: "2px", background: "var(--op-border)", flex: 1 }} />
            <div style={{ height: "0.25rem", borderRadius: "2px", background: accent + "60", flex: 1 }} />
          </div>
        ))}
      </div>

      {/* Total row */}
      <div style={{ marginTop: "auto", display: "flex", justifyContent: "flex-end" }}>
        <div style={{ height: "0.375rem", borderRadius: "2px", background: accent, width: "28%" }} />
      </div>

      {/* Brand color indicator at bottom */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: "3px",
          background: accent,
          borderRadius: "0 0 8px 8px",
        }}
      />
    </div>
  );
}

export default function QuoteTemplateCard({ template, onSelect, onEdit, onDelete }: QuoteTemplateCardProps) {
  const [hovered, setHovered] = useState(false);
  const sectionCount = Array.isArray(template.sections)
    ? template.sections.filter(s => s.visible).length
    : 0;
  const accent = template.primaryColor ?? "var(--op-accent)";

  return (
    <div
      className="op-section-card"
      style={{
        cursor: onSelect ? "pointer" : "default",
        transition: "box-shadow 180ms cubic-bezier(0.25, 0.46, 0.45, 0.94), transform 180ms cubic-bezier(0.25, 0.46, 0.45, 0.94), border-color 180ms",
        boxShadow: hovered ? "var(--op-shadow-lg)" : "var(--op-shadow-card)",
        transform: hovered ? "translateY(-3px)" : "none",
        borderColor: hovered ? accent : "var(--op-border)",
        overflow: "visible",
        position: "relative",
        background: "#fff",
        borderRadius: "var(--op-radius-xl)",
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => onSelect?.(template)}
    >
      {/* Thumbnail */}
      <div
        style={{
          height: "9.5rem",
          background: "var(--op-bg)",
          borderRadius: "var(--op-radius-xl) var(--op-radius-xl) 0 0",
          overflow: "hidden",
          position: "relative",
          borderBottom: "1px solid var(--op-border)",
        }}
      >
        <TemplateThumbnail template={template} />

        {/* Hover overlay with actions */}
        {hovered && (onEdit || onSelect || onDelete) && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "rgba(15, 23, 42, 0.68)",
              backdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.5rem",
              borderRadius: "var(--op-radius-xl) var(--op-radius-xl) 0 0",
              animation: "fadeSlideUp 160ms ease-out",
            }}
          >
            {onEdit && (
              <button
                className="op-btn op-btn--sm"
                style={{
                  background: "rgba(255,255,255,0.95)",
                  color: "var(--op-text)",
                  border: "1px solid var(--op-border)",
                  boxShadow: "var(--op-shadow-md)",
                }}
                onClick={e => { e.stopPropagation(); onEdit(template); }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: "0.25rem" }}>
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
                Edit
              </button>
            )}
            {onSelect && (
              <button
                className="op-btn op-btn--sm op-btn--primary"
                style={{ boxShadow: "var(--op-shadow-md)" }}
                onClick={e => { e.stopPropagation(); onSelect(template); }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: "0.25rem" }}>
                  <polyline points="15 17 19 21 23 17" />
                  <path d="M9 7h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z" />
                </svg>
                Use Template
              </button>
            )}
            {onDelete && (
              <button
                className="op-btn op-btn--sm op-btn--destructive"
                style={{ boxShadow: "var(--op-shadow-md)" }}
                onClick={e => { e.stopPropagation(); onDelete(template); }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: "0.25rem" }}>
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
                Delete
              </button>
            )}
          </div>
        )}

        {/* Default badge */}
        {template.isDefault && (
          <div style={{ position: "absolute", top: "0.625rem", left: "0.625rem", zIndex: 2 }}>
            <span className="op-badge op-badge--success" style={{ fontSize: "0.625rem", padding: "0.125rem 0.5rem" }}>
              Default
            </span>
          </div>
        )}

        {/* Layout type badge */}
        <div style={{ position: "absolute", top: "0.625rem", right: "0.625rem", zIndex: 2 }}>
          <span
            className="op-badge"
            style={{
              fontSize: "0.625rem",
              padding: "0.125rem 0.5rem",
              background: accent + "18",
              color: accent,
              border: `1px solid ${accent}40`,
            }}
          >
            {LAYOUT_ICONS[template.layout]}
            {LAYOUT_LABELS[template.layout]}
          </span>
        </div>
      </div>

      {/* Card body */}
      <div style={{ padding: "0.875rem 1rem 1rem" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "0.75rem" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span
              style={{
                fontWeight: 600,
                fontSize: "0.9375rem",
                color: "var(--op-text)",
                display: "block",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {template.name}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.375rem", fontSize: "0.75rem", color: "var(--op-muted)" }}>
              {template.createdAt && (
                <>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  <span>{new Date(template.createdAt).toLocaleDateString()}</span>
                </>
              )}
              <span style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
                  <rect x="3" y="3" width="7" height="9" rx="1" />
                  <rect x="14" y="3" width="7" height="5" rx="1" />
                  <rect x="14" y="12" width="7" height="9" rx="1" />
                  <rect x="3" y="12" width="7" height="5" rx="1" />
                </svg>
                <span>{sectionCount} section{sectionCount !== 1 ? "s" : ""}</span>
              </span>
            </div>
          </div>

          {/* Brand color swatch */}
          <div
            style={{
              width: "1.75rem",
              height: "1.75rem",
              borderRadius: "var(--op-radius-lg)",
              background: accent,
              border: "2px solid #fff",
              boxShadow: "var(--op-shadow-sm)",
              flexShrink: 0,
              position: "relative",
            }}
            title="Primary brand color"
          >
            {template.logoUrl && (
              <img
                src={template.logoUrl}
                alt=""
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  borderRadius: "calc(var(--op-radius-lg) - 2px)",
                  opacity: 0.9,
                }}
                onError={e => { (e.target as HTMLImageElement).style.display = "none"; }}
              />
            )}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes fadeSlideUp {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
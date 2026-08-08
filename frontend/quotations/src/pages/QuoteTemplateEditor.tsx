import React, { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useQuoteTemplate } from "../hooks";
import { updateQuoteTemplate } from "../api";

const LAYOUTS = ["standard", "professional", "minimal", "custom"] as const;
type Layout = typeof LAYOUTS[number];

interface TemplateSection {
  type: string;
  label: string;
  content: string;
  visible: boolean;
}

interface TemplateForm {
  name: string;
  layout: Layout;
  logoUrl: string;
  primaryColor: string;
  sections: TemplateSection[];
  isDefault: boolean;
}

const DEFAULT_SECTIONS: TemplateSection[] = [
  { type: "header",      label: "Header",       content: "Thank you for your interest in our services.",  visible: true },
  { type: "line_items",  label: "Line Items",    content: "",                                              visible: true },
  { type: "totals",      label: "Totals",        content: "",                                              visible: true },
  { type: "terms",       label: "Terms & Conditions", content: "Payment is due within 30 days of invoice.", visible: true },
  { type: "footer",      label: "Footer",        content: "We look forward to working with you.",          visible: true },
];

const LAYOUT_ACCENT: Record<Layout, string> = {
  standard:     "var(--op-info)",
  professional: "var(--op-text)",
  minimal:      "var(--op-gray-500)",
  custom:       "var(--op-chart-3)",
};

// ─── Skeleton ────────────────────────────────────────────────────────────────
function EditorSkeleton() {
  return (
    <div className="op-page-container">
      <div className="op-skeleton" style={{ height: "1.5rem", width: "16rem", borderRadius: "4px", marginBottom: "1.5rem" }} />
      <div className="layout-sidebar">
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="op-section-card" style={{ padding: "1.25rem" }}>
              <div className="op-skeleton" style={{ height: "1rem", width: "8rem", borderRadius: "4px", marginBottom: "0.75rem" }} />
              <div className="op-skeleton" style={{ height: "2.25rem", borderRadius: "6px" }} />
            </div>
          ))}
        </div>
        <div className="op-section-card op-skeleton" style={{ height: "32rem", borderRadius: "var(--op-radius-lg)" }} />
      </div>
    </div>
  );
}

// ─── Live Preview Panel ───────────────────────────────────────────────────────
function LivePreview({ form }: { form: TemplateForm }) {
  const accent = form.primaryColor || LAYOUT_ACCENT[form.layout] || "var(--op-info)";
  const visibleSections = form.sections.filter(s => s.visible);

  return (
    <div style={{
      background: "#fff",
      border: "1px solid var(--op-border)",
      borderRadius: "var(--op-radius-lg)",
      overflow: "hidden",
      fontFamily: "sans-serif",
      fontSize: "0.75rem",
      color: "var(--op-text)",
      boxShadow: "var(--op-shadow-card)",
    }}>
      {/* Preview header bar */}
      <div style={{ background: accent, padding: "0.5rem 0.75rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
        {form.logoUrl ? (
          <img src={form.logoUrl} alt="Logo" style={{ height: "1.5rem", objectFit: "contain", borderRadius: "2px" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
        ) : (
          <div style={{ height: "1.5rem", width: "3rem", background: "rgba(255,255,255,0.3)", borderRadius: "2px", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ color: "#fff", fontSize: "0.5rem", fontWeight: 700 }}>LOGO</span>
          </div>
        )}
        <span style={{ color: "#fff", fontWeight: 700, fontSize: "0.8rem", marginLeft: "auto" }}>QUOTE</span>
      </div>

      {/* Template name */}
      <div style={{ padding: "0.75rem 0.75rem 0.25rem", borderBottom: "2px solid " + accent }}>
        <div style={{ fontWeight: 700, fontSize: "0.875rem", color: accent }}>{form.name || "Untitled Template"}</div>
        <div style={{ color: "var(--op-muted)", fontSize: "0.65rem", marginTop: "0.125rem", textTransform: "capitalize" }}>{form.layout} layout</div>
      </div>

      {/* Sections */}
      <div style={{ padding: "0.5rem 0.75rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
{visibleSections.length === 0 ? (
        <div style={{ color: "var(--op-muted)", textAlign: "center", padding: "1rem 0", fontSize: "0.7rem" }}>No visible sections</div>
      ) : Array.isArray(visibleSections) && visibleSections.map((section, i) => (
          <div key={i}>
            <div style={{ fontWeight: 600, fontSize: "0.65rem", color: accent, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.2rem" }}>
              {section.label}
            </div>
            {section.type === "line_items" ? (
              <div style={{ border: "1px solid var(--op-gray-200)", borderRadius: "3px", overflow: "hidden" }}>
                <div style={{ display: "grid", gridTemplateColumns: "3fr 1fr 1fr 1fr", background: accent, padding: "0.2rem 0.4rem", gap: "0.25rem" }}>
                  {["Description", "Qty", "Price", "Total"].map(h => (
                    <div key={h} style={{ color: "#fff", fontSize: "0.55rem", fontWeight: 600 }}>{h}</div>
                  ))}
                </div>
                {[1, 2].map(row => (
                  <div key={row} style={{ display: "grid", gridTemplateColumns: "3fr 1fr 1fr 1fr", padding: "0.2rem 0.4rem", gap: "0.25rem", borderTop: "1px solid var(--op-gray-100)" }}>
                    <div style={{ background: "var(--op-bg)", height: "0.4rem", borderRadius: "2px" }} />
                    <div style={{ background: "var(--op-bg)", height: "0.4rem", borderRadius: "2px" }} />
                    <div style={{ background: "var(--op-bg)", height: "0.4rem", borderRadius: "2px" }} />
                    <div style={{ background: "var(--op-bg)", height: "0.4rem", borderRadius: "2px" }} />
                  </div>
                ))}
              </div>
            ) : section.type === "totals" ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.15rem" }}>
                {["Subtotal", "Tax", "Total"].map((label, idx) => (
                  <div key={label} style={{ display: "flex", gap: "0.75rem", fontWeight: idx === 2 ? 700 : 400, color: idx === 2 ? accent : "var(--op-secondary)" }}>
                    <span style={{ fontSize: "0.6rem" }}>{label}</span>
                    <span style={{ fontSize: "0.6rem" }}>$0.00</span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ color: "var(--op-muted)", fontSize: "0.65rem", lineHeight: 1.4 }}>
                {section.content || <span style={{ fontStyle: "italic" }}>No content</span>}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Section Row ─────────────────────────────────────────────────────────────
function SectionRow({
  section, index, total,
  onChange, onMove,
}: {
  section: TemplateSection;
  index: number;
  total: number;
  onChange: (index: number, updated: TemplateSection) => void;
  onMove: (from: number, to: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div style={{
      border: "1px solid var(--op-border)",
      borderRadius: "var(--op-radius-lg)",
      background: section.visible ? "#fff" : "var(--op-bg)",
      opacity: section.visible ? 1 : 0.6,
      transition: "opacity 150ms",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.625rem 0.75rem" }}>
        {/* Drag handle (visual only) */}
        <div style={{ cursor: "grab", color: "var(--op-muted)", flexShrink: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
          {[0, 1, 2].map(i => <div key={i} style={{ width: "14px", height: "2px", background: "currentColor", borderRadius: "1px" }} />)}
        </div>

        {/* Visibility toggle */}
        <label style={{ display: "flex", alignItems: "center", gap: "0.375rem", cursor: "pointer", flexShrink: 0 }}>
          <input
            type="checkbox"
            checked={section.visible}
            onChange={e => onChange(index, { ...section, visible: e.target.checked })}
            style={{ accentColor: "var(--op-accent)" }}
          />
        </label>

        {/* Label (inline editable) */}
        <input
          className="op-input"
          style={{ flex: 1, fontSize: "0.875rem", fontWeight: 500, padding: "0.25rem 0.5rem", height: "auto" }}
          value={section.label}
          onChange={e => onChange(index, { ...section, label: e.target.value })}
          placeholder="Section label"
        />

        {/* Type badge */}
        <span className="op-badge op-badge--neutral" style={{ fontSize: "0.625rem", flexShrink: 0, textTransform: "capitalize" }}>
          {section.type.replace(/_/g, " ")}
        </span>

        {/* Move up/down */}
        <div style={{ display: "flex", gap: "0.25rem", flexShrink: 0 }}>
          <button
            className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
            title="Move up"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="18 15 12 9 6 15" /></svg>
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
            disabled={index === total - 1}
            onClick={() => onMove(index, index + 1)}
            title="Move down"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9" /></svg>
          </button>
        </div>

        {/* Expand/collapse content */}
        {section.type !== "line_items" && section.type !== "totals" && (
          <button
            className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
            onClick={() => setExpanded(v => !v)}
            title={expanded ? "Collapse" : "Edit content"}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ transform: expanded ? "rotate(180deg)" : "none", transition: "transform 150ms" }}>
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        )}
      </div>

      {expanded && section.type !== "line_items" && section.type !== "totals" && (
        <div style={{ padding: "0 0.75rem 0.75rem" }}>
          <textarea
            className="op-input"
            style={{ width: "100%", minHeight: "5rem", resize: "vertical", fontSize: "0.8125rem" }}
            value={section.content}
            onChange={e => onChange(index, { ...section, content: e.target.value })}
            placeholder="Section content…"
          />
        </div>
      )}
    </div>
  );
}

// ─── Main Editor ──────────────────────────────────────────────────────────────
export default function QuoteTemplateEditor() {
  const { t: _t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = id === "new";

  const { data: templateData, isLoading } = useQuoteTemplate(isNew ? "" : id!);

  const [form, setForm] = useState<TemplateForm>({
    name: "",
    layout: "standard",
    logoUrl: "",
    primaryColor: "var(--op-info)",
    sections: DEFAULT_SECTIONS,
    isDefault: false,
  });
  const [saving, setSaving] = useState(false);
  const [logoMode, setLogoMode] = useState<"url" | "upload">("url");

  // Populate form when template data loads
  useEffect(() => {
    if (!templateData) return;
    const raw = templateData as Record<string, unknown>;
    const t = (raw["template"] as Record<string, unknown> | undefined) ?? raw;
    setForm({
      name:         String(t["name"]         ?? ""),
      layout:       (t["layout"]       ?? "standard") as Layout,
      logoUrl:      String(t["logoUrl"]      ?? t["logo_url"] ?? ""),
      primaryColor: String(t["primaryColor"] ?? t["primary_color"] ?? "var(--op-info)"),
      sections:     Array.isArray(t["sections"]) && (t["sections"] as unknown[]).length > 0 ? t["sections"] as TemplateSection[] : DEFAULT_SECTIONS,
      isDefault:    Boolean(t["isDefault"]    ?? t["is_default"] ?? false),
    });
  }, [templateData]);

  const setField = useCallback(<K extends keyof TemplateForm>(key: K, value: TemplateForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
  }, []);

  function handleSectionChange(index: number, updated: TemplateSection) {
    setForm(prev => {
      const sections = [...prev.sections];
      sections[index] = updated;
      return { ...prev, sections };
    });
  }

  function handleSectionMove(from: number, to: number) {
    setForm(prev => {
      const sections = [...prev.sections];
      const [moved] = sections.splice(from, 1);
      sections.splice(to, 0, moved);
      return { ...prev, sections };
    });
  }

  async function handleSave() {
    if (!form.name.trim()) {
      toast.error("Template name is required");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name:         form.name,
        layout:       form.layout,
        logoUrl:      form.logoUrl || null,
        primaryColor: form.primaryColor,
        sections:     form.sections,
        isDefault:    form.isDefault,
      };
      await updateQuoteTemplate(id!, payload);
      toast.success("Template saved");
      navigate("/quotations/templates");
    } catch {
      toast.error("Failed to save template");
    } finally {
      setSaving(false);
    }
  }

  if (!isNew && isLoading) return <EditorSkeleton />;

  if (!isNew && !isLoading && !templateData) {
    return (
      <div className="op-page-container">
        <div className="op-alert op-alert--danger">Template not found.</div>
        <button className="op-btn op-btn--ghost" style={{ marginTop: "1rem" }} onClick={() => navigate("/quotations/templates")}>
          Back to Templates
        </button>
      </div>
    );
  }

  return (
    <div className="op-page-container">
      {/* Breadcrumb */}
      <nav style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.8125rem", color: "var(--op-muted)", marginBottom: "1rem" }}>
        <button className="op-btn op-btn--ghost op-btn--sm" style={{ padding: "0 0.25rem", color: "var(--op-muted)" }} onClick={() => navigate("/quotations")}>
          Quotations
        </button>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        <button className="op-btn op-btn--ghost op-btn--sm" style={{ padding: "0 0.25rem", color: "var(--op-muted)" }} onClick={() => navigate("/quotations/templates")}>
          Templates
        </button>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        <span style={{ color: "var(--op-text)" }}>Edit Template</span>
      </nav>

      {/* Page header */}
      <div className="op-page-header" style={{ marginBottom: "1.5rem" }}>
        <div>
          <h1 className="op-page-title">{form.name || "Edit Template"}</h1>
          <p className="op-page-subtitle" style={{ textTransform: "capitalize" }}>{form.layout} layout</p>
        </div>
        <div className="op-page-actions">
          <button className="op-btn op-btn--ghost" onClick={() => navigate("/quotations/templates")} disabled={saving}>
            Cancel
          </button>
          <button className="op-btn op-btn--primary" onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save Template"}
          </button>
        </div>
      </div>

      {/* Two-column layout: editor + preview */}
      <div className="layout-sidebar">

        {/* ── Left: Editor panels ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>

          {/* 1. Name & Layout */}
          <div className="op-section-card">
            <div className="op-section-card__header"><span className="op-section-card__title">Template Details</span></div>
            <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {/* Name */}
              <div>
                <label className="op-input__label">Template Name</label>
                <input
                  className="op-input"
                  value={form.name}
                  onChange={e => setField("name", e.target.value)}
                  placeholder="e.g. Enterprise Proposal"
                />
              </div>

              {/* Layout picker */}
              <div>
                <label className="op-input__label">Layout</label>
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  {LAYOUTS.map(layout => (
                    <button
                      key={layout}
                      type="button"
                      onClick={() => {
                        setField("layout", layout);
                        if (!form.primaryColor || form.primaryColor === LAYOUT_ACCENT[form.layout]) {
                          setField("primaryColor", LAYOUT_ACCENT[layout]);
                        }
                      }}
                      style={{
                        padding: "0.375rem 0.875rem",
                        borderRadius: "var(--op-radius-lg)",
                        border: form.layout === layout ? `2px solid ${form.primaryColor || LAYOUT_ACCENT[layout]}` : "2px solid var(--op-border)",
                        background: form.layout === layout ? (form.primaryColor || LAYOUT_ACCENT[layout]) + "18" : "transparent",
                        color: form.layout === layout ? (form.primaryColor || LAYOUT_ACCENT[layout]) : "var(--op-text)",
                        fontWeight: form.layout === layout ? 600 : 400,
                        fontSize: "0.875rem",
                        cursor: "pointer",
                        textTransform: "capitalize",
                        transition: "all 120ms",
                      }}
                    >
                      {layout}
                    </button>
                  ))}
                </div>
              </div>

              {/* Default toggle */}
              <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontSize: "0.875rem" }}>
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={e => setField("isDefault", e.target.checked)}
                  style={{ accentColor: "var(--op-accent)", width: "1rem", height: "1rem" }}
                />
                <span>Set as default template</span>
                {form.isDefault && <span className="op-badge op-badge--success" style={{ fontSize: "0.625rem" }}>Default</span>}
              </label>
            </div>
          </div>

          {/* 2. Logo */}
          <div className="op-section-card">
            <div className="op-section-card__header"><span className="op-section-card__title">Logo</span></div>
            <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {/* Mode toggle */}
              <div style={{ display: "flex", gap: "0.5rem" }}>
                {(["url", "upload"] as const).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    className={`btn op-btn--sm ${logoMode === mode ? "op-btn--primary" : "op-btn--secondary"}`}
                    onClick={() => setLogoMode(mode)}
                  >
                    {mode === "url" ? "URL" : "Upload"}
                  </button>
                ))}
              </div>

              {logoMode === "url" ? (
                <div>
                  <label className="op-input__label">Logo URL</label>
                  <input
                    className="op-input"
                    type="url"
                    value={form.logoUrl}
                    onChange={e => setField("logoUrl", e.target.value)}
                    placeholder="https://example.com/logo.png"
                  />
                </div>
              ) : (
                <div>
                  <label className="op-input__label">Upload Logo</label>
                  <input
                    className="op-input"
                    type="file"
                    accept="image/*"
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = ev => setField("logoUrl", ev.target?.result as string);
                      reader.readAsDataURL(file);
                    }}
                  />
                  <p style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: "0.25rem" }}>
                    PNG, JPG, SVG — max 2 MB. Will be stored as a data URL for preview.
                  </p>
                </div>
              )}

              {/* Logo preview */}
              {form.logoUrl && (
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                  <img
                    src={form.logoUrl}
                    alt="Logo preview"
                    style={{ height: "3rem", maxWidth: "10rem", objectFit: "contain", border: "1px solid var(--op-border)", borderRadius: "4px", padding: "0.25rem", background: "#fff" }}
                    onError={e => { (e.target as HTMLImageElement).style.opacity = "0.3"; }}
                  />
                  <button
                    className="op-btn op-btn--ghost op-btn--sm"
                    style={{ color: "var(--op-danger)" }}
                    onClick={() => setField("logoUrl", "")}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 3. Color */}
          <div className="op-section-card">
            <div className="op-section-card__header"><span className="op-section-card__title">Brand Color</span></div>
            <div className="op-section-card__body">
              <label className="op-input__label">Primary Color</label>
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <input
                  type="color"
                  value={form.primaryColor}
                  onChange={e => setField("primaryColor", e.target.value)}
                  style={{ width: "3rem", height: "2.25rem", padding: "0.125rem", border: "1px solid var(--op-border)", borderRadius: "6px", cursor: "pointer" }}
                />
                <input
                  className="op-input"
                  value={form.primaryColor}
                  onChange={e => {
                    const val = e.target.value;
                    if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) setField("primaryColor", val);
                  }}
                  style={{ width: "8rem", fontFamily: "monospace" }}
                  placeholder="var(--op-info)"
                  maxLength={7}
                />
                {/* Swatch preview */}
                <div style={{
                  width: "2.25rem", height: "2.25rem",
                  borderRadius: "50%",
                  background: form.primaryColor,
                  border: "2px solid var(--op-border)",
                  flexShrink: 0,
                }} />
                <span style={{ fontSize: "0.8125rem", color: "var(--op-muted)" }}>Live preview →</span>
              </div>
              {/* Quick presets */}
              <div style={{ display: "flex", gap: "0.375rem", marginTop: "0.75rem", flexWrap: "wrap" }}>
                {["var(--op-info)", "var(--op-text)", "var(--op-gray-500)", "var(--op-chart-3)", "var(--op-badge-green)", "var(--op-badge-red)", "var(--op-badge-amber)", "var(--op-accent-dk)"].map(color => (
                  <button
                    key={color}
                    type="button"
                    title={color}
                    onClick={() => setField("primaryColor", color)}
                    style={{
                      width: "1.5rem", height: "1.5rem",
                      borderRadius: "50%",
                      background: color,
                      border: form.primaryColor === color ? "2px solid var(--op-text)" : "2px solid transparent",
                      cursor: "pointer",
                      transition: "border-color 100ms",
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* 4. Sections editor */}
          <div className="op-section-card">
            <div className="op-section-card__header">
              <span className="op-section-card__title">Sections</span>
              <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
                {form.sections.filter(s => s.visible).length} of {form.sections.length} visible
              </span>
            </div>
            <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              {Array.isArray(form.sections) && form.sections.map((section, i) => (
                <SectionRow
                  key={section.type + i}
                  section={section}
                  index={i}
                  total={form.sections.length}
                  onChange={handleSectionChange}
                  onMove={handleSectionMove}
                />
              ))}
            </div>
          </div>

        </div>

        {/* ── Right: Live preview ── */}
        <div style={{ position: "sticky", top: "1.5rem" }}>
          <div style={{ marginBottom: "0.5rem", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Live Preview
          </div>
          <LivePreview form={form} />
          <p style={{ fontSize: "0.7rem", color: "var(--op-muted)", marginTop: "0.5rem", textAlign: "center" }}>
            Preview updates as you edit
          </p>
        </div>

      </div>
    </div>
  );
}

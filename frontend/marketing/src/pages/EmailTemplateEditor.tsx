import React, { useState, useEffect, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { Check, X } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface EmailBlock {
  id: string;
  type: "heading" | "text" | "image" | "button" | "divider" | "dynamic";
  content: string;
  condition?: string;       // for dynamic blocks: attribute condition
  conditionValue?: string;  // value to match
  trueContent?: string;     // shown when condition matches
  falseContent?: string;    // shown when condition doesn't match
  styles?: Record<string, string>;
}

interface MergeField {
  key: string;
  label: string;
  defaultValue: string;
}

interface EmailTemplate {
  id: string;
  name: string;
  category: string;
  html?: string;
  textContent?: string;
  mergeFields?: MergeField[];
  updatedAt?: string;
}

interface Contact {
  id: string;
  firstName?: string;
  lastName?: string;
  email: string;
  company?: string;
  title?: string;
}

// ── Default merge fields ──────────────────────────────────────────────────────

const DEFAULT_MERGE_FIELDS: MergeField[] = [
  { key: "{{first_name}}",   label: "First Name",   defaultValue: "Friend"       },
  { key: "{{last_name}}",    label: "Last Name",    defaultValue: ""             },
  { key: "{{full_name}}",    label: "Full Name",    defaultValue: "Valued Customer" },
  { key: "{{email}}",        label: "Email",        defaultValue: "user@example.com" },
  { key: "{{company}}",      label: "Company",      defaultValue: "Your Company" },
  { key: "{{title}}",        label: "Job Title",    defaultValue: ""             },
  { key: "{{unsubscribe_url}}", label: "Unsubscribe URL", defaultValue: "#unsubscribe" },
];

const BLOCK_DEFAULTS: Record<EmailBlock["type"], Partial<EmailBlock>> = {
  heading:  { content: "Your Heading Here" },
  text:     { content: "Add your message here. Use merge tags like {{first_name}} to personalize." },
  image:    { content: "https://placehold.co/600x200" },
  button:   { content: "Click Here" },
  divider:  { content: "" },
  dynamic:  {
    content: "",
    condition: "title",
    conditionValue: "",
    trueContent: "Content shown when condition matches.",
    falseContent: "Default content shown otherwise.",
  },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function newBlock(type: EmailBlock["type"]): EmailBlock {
  const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { id, type, ...BLOCK_DEFAULTS[type] } as EmailBlock;
}

function applyMergeTags(text: string, contact: Contact | null, fields: MergeField[]): string {
  if (!contact) return text;
  let result = text;
  for (const f of fields) {
    const value =
      f.key === "{{first_name}}"  ? (contact.firstName  ?? f.defaultValue) :
      f.key === "{{last_name}}"   ? (contact.lastName   ?? f.defaultValue) :
      f.key === "{{full_name}}"   ? ([contact.firstName, contact.lastName].filter(Boolean).join(" ") || f.defaultValue) :
      f.key === "{{email}}"       ? (contact.email      ?? f.defaultValue) :
      f.key === "{{company}}"     ? (contact.company    ?? f.defaultValue) :
      f.key === "{{title}}"       ? (contact.title      ?? f.defaultValue) :
      f.defaultValue;
    result = result.split(f.key).join(value);
  }
  return result;
}

function evaluateDynamicBlock(block: EmailBlock, contact: Contact | null): string {
  if (!contact || !block.condition) return block.falseContent ?? block.trueContent ?? "";
  const contactVal = (contact as unknown as Record<string, unknown>)[block.condition];
  const matches = block.conditionValue
    ? String(contactVal ?? "").toLowerCase() === block.conditionValue.toLowerCase()
    : !!contactVal;
  return matches ? (block.trueContent ?? "") : (block.falseContent ?? "");
}

function blocksToHtml(blocks: EmailBlock[], mergeFields: MergeField[], contact: Contact | null = null): string {
  const rows = blocks.map(b => {
    if (b.type === "heading") {
      const text = contact ? applyMergeTags(b.content, contact, mergeFields) : b.content;
      return `<h2 style="font-size:22px;margin:0 0 12px">${text}</h2>`;
    }
    if (b.type === "text") {
      const text = contact ? applyMergeTags(b.content, contact, mergeFields) : b.content;
      return `<p style="margin:0 0 12px;line-height:1.6">${text.replace(/\n/g, "<br>")}</p>`;
    }
    if (b.type === "image") {
      return `<img src="${b.content}" style="max-width:100%;display:block;margin:0 0 12px" alt="" />`;
    }
    if (b.type === "button") {
      const text = contact ? applyMergeTags(b.content, contact, mergeFields) : b.content;
      return `<div style="text-align:center;margin:16px 0"><a href="#" style="background:var(--op-accent-dk);color:#fff;padding:12px 28px;border-radius:4px;text-decoration:none;display:inline-block;font-weight:600">${text}</a></div>`;
    }
    if (b.type === "divider") {
      return `<hr style="border:none;border-top:1px solid var(--op-gray-200);margin:16px 0" />`;
    }
    if (b.type === "dynamic") {
      const resolved = contact ? evaluateDynamicBlock(b, contact) : (b.trueContent ?? "");
      const text = contact ? applyMergeTags(resolved, contact, mergeFields) : resolved;
      return `<div style="margin:0 0 12px">${text.replace(/\n/g, "<br>")}</div>`;
    }
    return "";
  }).join("\n");

  return `<!DOCTYPE html><html><body style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;color:var(--op-text)">${rows}</body></html>`;
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function Skeleton({ width = "100%", height = 16 }: { width?: string | number; height?: number }) {
  return <div className="op-skeleton" style={{ width, height, borderRadius: 6, display: "inline-block" }} />;
}

// ── EmailMergeTagPicker ───────────────────────────────────────────────────────

function EmailMergeTagPicker({
  fields,
  onInsert,
}: {
  fields: MergeField[];
  onInsert: (tag: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button
        className="op-btn op-btn--ghost op-btn--sm"
        onClick={() => setOpen(o => !o)}
        title="Insert merge tag"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: 4 }}>
          <path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18" />
        </svg>
        Merge Tag
      </button>
      {open && (
        <div
          role="listbox"
          aria-label="Merge tags"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            zIndex: 200,
            background: "var(--op-surface)",
            border: "1px solid var(--op-border)",
            borderRadius: 8,
            boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
            minWidth: 220,
            overflow: "hidden",
          }}
        >
          <div style={{ padding: "8px 12px", fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid var(--op-border)" }}>
            Contact Fields
          </div>
          {fields.map(f => (
            <button
              key={f.key}
              role="option"
              aria-selected={false}
              onClick={() => { onInsert(f.key); setOpen(false); }}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "8px 12px",
                background: "none",
                border: "none",
                cursor: "pointer",
                textAlign: "left",
                fontSize: 13,
                color: "var(--op-text)",
                gap: 8,
              }}
              onMouseEnter={e => (e.currentTarget.style.background = "var(--op-bg)")}
              onMouseLeave={e => (e.currentTarget.style.background = "none")}
            >
              <span>{f.label}</span>
              <code style={{ fontSize: 11, color: "var(--op-accent)", background: "var(--op-bg)", padding: "1px 5px", borderRadius: 4 }}>
                {f.key}
              </code>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── DynamicContentBlock editor ────────────────────────────────────────────────

function DynamicBlockEditor({
  block,
  onChange,
}: {
  block: EmailBlock;
  onChange: (patch: Partial<EmailBlock>) => void;
}) {
  const CONDITION_FIELDS = [
    { value: "title",     label: "Job Title" },
    { value: "company",   label: "Company"   },
    { value: "firstName", label: "First Name" },
    { value: "lastName",  label: "Last Name"  },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="op-form-group">
        <label className="op-form-label" style={{ fontSize: 12 }}>Condition Field</label>
        <select
          className="op-input"
          value={block.condition ?? "title"}
          onChange={e => onChange({ condition: e.target.value })}
        >
          {CONDITION_FIELDS.map(f => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
      </div>
      <div className="op-form-group">
        <label className="op-form-label" style={{ fontSize: 12 }}>Equals (leave blank = any value)</label>
        <input
          className="op-input"
          value={block.conditionValue ?? ""}
          onChange={e => onChange({ conditionValue: e.target.value })}
          placeholder="e.g. Manager"
        />
      </div>
      <div className="op-form-group">
        <label className="op-form-label" style={{ fontSize: 12, color: "var(--op-success)" }}>
          <Check size={14} /> Content when condition matches
        </label>
        <textarea
          className="op-input"
          rows={3}
          value={block.trueContent ?? ""}
          onChange={e => onChange({ trueContent: e.target.value })}
          placeholder="Shown when condition is true…"
        />
      </div>
      <div className="op-form-group">
        <label className="op-form-label" style={{ fontSize: 12, color: "var(--op-danger)", display: "inline-flex", alignItems: "center", gap: 4 }}>
          <X size={12} /> Default content (condition not met)
        </label>
        <textarea
          className="op-input"
          rows={3}
          value={block.falseContent ?? ""}
          onChange={e => onChange({ falseContent: e.target.value })}
          placeholder="Shown when condition is false…"
        />
      </div>
    </div>
  );
}

// ── Block Preview ─────────────────────────────────────────────────────────────

function BlockPreview({
  block,
  selected,
  previewContact,
  mergeFields,
  onClick,
}: {
  block: EmailBlock;
  selected: boolean;
  previewContact: Contact | null;
  mergeFields: MergeField[];
  onClick: () => void;
}) {
  const border = selected ? "2px solid var(--op-accent, var(--op-accent-dk))" : "2px solid transparent";

  function resolve(text: string) {
    return previewContact ? applyMergeTags(text, previewContact, mergeFields) : text;
  }

  return (
    <div
      onClick={onClick}
      style={{ border, borderRadius: 4, padding: "8px 12px", cursor: "pointer", marginBottom: 4, background: "#fff" }}
    >
      {block.type === "heading" && (
        <h2 style={{ margin: 0, fontSize: 22 }}>{resolve(block.content)}</h2>
      )}
      {block.type === "text" && (
        <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{resolve(block.content)}</p>
      )}
      {block.type === "image" && (
        <img src={block.content} alt="email block" style={{ maxWidth: "100%", display: "block" }} />
      )}
      {block.type === "button" && (
        <div style={{ textAlign: "center" }}>
          <span style={{ background: "var(--op-accent)", color: "#fff", padding: "10px 24px", borderRadius: 4, display: "inline-block" }}>
            {resolve(block.content)}
          </span>
        </div>
      )}
      {block.type === "divider" && (
        <hr style={{ border: "none", borderTop: "1px solid var(--op-gray-200)" }} />
      )}
      {block.type === "dynamic" && (
        <div style={{ border: "1px dashed var(--op-chart-3)", borderRadius: 4, padding: "8px 10px", background: "var(--op-accent-lt)" }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: "var(--op-chart-3)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Dynamic Block — if {block.condition} {block.conditionValue ? `= "${block.conditionValue}"` : "has value"}
          </div>
          <div style={{ fontSize: 13, color: "#333" }}>
            {previewContact
              ? resolve(evaluateDynamicBlock(block, previewContact))
              : <em style={{ color: "#aaa" }}>{block.trueContent || "No content set"}</em>
            }
          </div>
        </div>
      )}
    </div>
  );
}

// ── Preview-as-Contact Panel ──────────────────────────────────────────────────

function PreviewAsContactPanel({
  templateId,
  blocks,
  mergeFields,
  subject,
  onClose,
}: {
  templateId: string;
  blocks: EmailBlock[];
  mergeFields: MergeField[];
  subject: string;
  onClose: () => void;
}) {
  const [contactSearch, setContactSearch] = useState("");
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [useLocalPreview, setUseLocalPreview] = useState(false);

  const { data: contacts, isLoading: contactsLoading } = useQuery<Contact[]>({
    queryKey: ["contacts-search", contactSearch],
    queryFn: () =>
      api.get("/api/crm/contacts", { params: { search: contactSearch, limit: 20 } })
        .then(r => Array.isArray(r.data) ? r.data : r.data?.contacts ?? []),
    enabled: contactSearch.length >= 2,
    staleTime: 30_000,
  });

  async function handlePreview(contact: Contact) {
    setSelectedContact(contact);
    setPreviewLoading(true);
    setPreviewHtml(null);
    try {
      const res = await api.post(`/api/marketing/email-templates/${templateId}/preview`, { contactId: contact.id });
      const html = typeof res.data === "string" ? res.data : res.data?.html ?? null;
      if (html) {
        setPreviewHtml(html);
        setUseLocalPreview(false);
      } else {
        throw new Error("empty");
      }
    } catch {
      // Fall back to local rendering
      const localHtml = blocksToHtml(blocks, mergeFields, contact);
      setPreviewHtml(localHtml);
      setUseLocalPreview(true);
    } finally {
      setPreviewLoading(false);
    }
  }

  const displayContacts = contacts ?? [];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        zIndex: 500,
        display: "flex",
        alignItems: "stretch",
        justifyContent: "flex-end",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          width: "min(760px, 95vw)",
          background: "var(--op-surface)",
          display: "flex",
          flexDirection: "column",
          boxShadow: "-8px 0 32px rgba(0,0,0,0.18)",
          overflow: "hidden",
        }}
        role="dialog"
        aria-label="Preview as contact"
      >
        {/* Header */}
        <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--op-border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Preview as Contact</div>
            <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 2 }}>
              See how this email looks for a specific contact
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-muted)", fontSize: 20, padding: "2px 6px" }}
            aria-label="Close preview"
          ><X size={14} /></button>
        </div>

        {/* Contact search */}
        <div style={{ padding: "14px 20px", borderBottom: "1px solid var(--op-border)" }}>
          <label className="op-form-label" style={{ marginBottom: 6 }}>Search contact</label>
          <input
            className="op-input"
            placeholder="Type a name or email…"
            value={contactSearch}
            onChange={e => setContactSearch(e.target.value)}
            autoFocus
          />
          {contactSearch.length >= 2 && (
            <div style={{ marginTop: 8, maxHeight: 180, overflowY: "auto", border: "1px solid var(--op-border)", borderRadius: 6 }}>
              {contactsLoading ? (
                <div style={{ padding: "10px 14px", color: "var(--op-muted)", fontSize: 13 }}>Searching…</div>
              ) : displayContacts.length === 0 ? (
                <div style={{ padding: "10px 14px", color: "var(--op-muted)", fontSize: 13 }}>No contacts found</div>
              ) : (
                displayContacts.map(c => (
                  <button
                    key={c.id}
                    onClick={() => { setContactSearch(""); handlePreview(c); }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      width: "100%",
                      padding: "9px 14px",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      textAlign: "left",
                      borderBottom: "1px solid var(--op-border)",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.background = "var(--op-bg)")}
                    onMouseLeave={e => (e.currentTarget.style.background = "none")}
                  >
                    <div
                      style={{
                        width: 32, height: 32, borderRadius: "50%",
                        background: "var(--op-accent, var(--op-accent-dk))",
                        color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 12, fontWeight: 700, flexShrink: 0,
                      }}
                    >
                      {(c.firstName?.[0] ?? c.email[0]).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--op-text)" }}>
                        {[c.firstName, c.lastName].filter(Boolean).join(" ") || c.email}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--op-muted)" }}>
                        {c.email}{c.company ? ` · ${c.company}` : ""}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Preview area */}
        <div style={{ flex: 1, overflow: "auto", padding: 20, background: "var(--op-gray-100)" }}>
          {!selectedContact && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-muted)", gap: 8 }}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
              </svg>
              <div style={{ fontSize: 14 }}>Search for a contact to preview the email</div>
            </div>
          )}
          {selectedContact && previewLoading && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Skeleton height={40} />
              <Skeleton height={120} />
              <Skeleton height={20} />
              <Skeleton height={20} width="80%" />
              <Skeleton height={40} width="40%" />
            </div>
          )}
          {selectedContact && !previewLoading && previewHtml && (
            <div>
              {/* Contact info bar */}
              <div style={{ background: "var(--op-surface)", borderRadius: 8, padding: "10px 14px", marginBottom: 12, display: "flex", alignItems: "center", gap: 10, border: "1px solid var(--op-border)" }}>
                <div style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--op-accent, var(--op-accent-dk))", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
                  {(selectedContact.firstName?.[0] ?? selectedContact.email[0]).toUpperCase()}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {[selectedContact.firstName, selectedContact.lastName].filter(Boolean).join(" ") || selectedContact.email}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--op-muted)" }}>
                    {selectedContact.email}{selectedContact.company ? ` · ${selectedContact.company}` : ""}
                  </div>
                </div>
                {useLocalPreview && (
                  <span style={{ fontSize: 11, color: "var(--op-muted)", fontStyle: "italic" }}>local preview</span>
                )}
              </div>
              {/* Subject preview */}
              <div style={{ background: "var(--op-surface)", borderRadius: 8, padding: "8px 14px", marginBottom: 12, border: "1px solid var(--op-border)", fontSize: 13 }}>
                <span style={{ color: "var(--op-muted)", marginRight: 6 }}>Subject:</span>
                <strong>{applyMergeTags(subject, selectedContact, mergeFields)}</strong>
              </div>
              <iframe
                srcDoc={previewHtml}
                title="Email preview"
                style={{ width: "100%", minHeight: 500, border: "none", borderRadius: 8, background: "#fff" }}
                sandbox="allow-same-origin"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function EmailTemplateEditor() {
  const { t: _t } = useTranslation();
  const { id: templateId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isNew = templateId === "new";

  // Editor state
  const [blocks, setBlocks] = useState<EmailBlock[]>([
    newBlock("heading"),
    newBlock("text"),
    newBlock("button"),
  ]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [subject, setSubject] = useState("Your Email Subject");
  const [templateName, setTemplateName] = useState("Untitled Template");
  const [templateCategory, setTemplateCategory] = useState("newsletter");
  const [mergeFields, setMergeFields] = useState<MergeField[]>(DEFAULT_MERGE_FIELDS);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [activeTab, setActiveTab] = useState<"edit" | "html">("edit");

  // Inline preview contact (live merge tag preview in canvas)
  const [inlinePreviewContact, setInlinePreviewContact] = useState<Contact | null>(null);

  const selectedBlock = blocks.find(b => b.id === selectedId) ?? null;

  // Load existing template
  const { isLoading: templateLoading, data: templateData } = useQuery<EmailTemplate>({
    queryKey: ["email-template-detail", templateId],
    queryFn: () =>
      api.get(`/api/marketing/email-templates/${templateId}`).then(r => r.data as EmailTemplate),
    enabled: !isNew && !!templateId,
  });

  useEffect(() => {
    if (!templateData) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initializing form from fetched data
    if (templateData.name) setTemplateName(templateData.name);
    if (templateData.category) setTemplateCategory(templateData.category);
    if (templateData.mergeFields?.length) setMergeFields(templateData.mergeFields);
  }, [templateData]);

  // Save template mutation
  const saveMutation = useMutation({
    mutationFn: (payload: { name: string; category: string; html: string; textContent: string; mergeFields: MergeField[] }) => {
      if (isNew) {
        return api.post("/api/marketing/email-templates", payload).then(r => r.data);
      }
      return api.patch(`/api/marketing/email-templates/${templateId}`, payload).then(r => r.data);
    },
    onSuccess: (data) => {
      toast.success("Template saved");
      qc.invalidateQueries({ queryKey: ["email-templates"] });
      qc.invalidateQueries({ queryKey: ["email-template-detail", templateId] });
      if (isNew && data?.id) {
        navigate(`/marketing/templates/${data.id}/edit`, { replace: true });
      }
    },
    onError: () => toast.error("Failed to save template"),
  });

  const handleSave = useCallback(() => {
    const html = blocksToHtml(blocks, mergeFields);
    const textContent = blocks
      .map(b => {
        if (b.type === "dynamic") return b.trueContent ?? "";
        return b.content;
      })
      .filter(Boolean)
      .join("\n\n");
    saveMutation.mutate({ name: templateName, category: templateCategory, html, textContent, mergeFields });
  }, [blocks, mergeFields, saveMutation, templateName, templateCategory]);

  // Block operations
  function updateBlock(id: string, patch: Partial<EmailBlock>) {
    setBlocks(bs => bs.map(b => b.id === id ? { ...b, ...patch } : b));
  }

  function removeBlock(id: string) {
    setBlocks(bs => bs.filter(b => b.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  function moveBlock(from: number, to: number) {
    setBlocks(bs => {
      const next = [...bs];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });
  }

  function duplicateBlock(id: string) {
    const idx = blocks.findIndex(b => b.id === id);
    if (idx === -1) return;
    const copy = { ...blocks[idx]!, id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}` };
    setBlocks(bs => {
      const next = [...bs];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  }

  // Insert merge tag into selected block's content
  function insertMergeTag(tag: string) {
    if (!selectedBlock) {
      toast.info("Select a text block first to insert a merge tag");
      return;
    }
    if (selectedBlock.type === "dynamic") {
      updateBlock(selectedBlock.id, { trueContent: (selectedBlock.trueContent ?? "") + tag });
    } else if (selectedBlock.type !== "divider" && selectedBlock.type !== "image") {
      updateBlock(selectedBlock.id, { content: selectedBlock.content + tag });
    } else {
      toast.info("Select a text or heading block to insert a merge tag");
    }
  }

  // Keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape") setSelectedId(null);
      if ((e.key === "s" || e.key === "S") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleSave();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [handleSave]);

  const BLOCK_TYPES: { type: EmailBlock["type"]; label: string }[] = [
    { type: "heading", label: "Heading" },
    { type: "text",    label: "Text"    },
    { type: "image",   label: "Image"   },
    { type: "button",  label: "Button"  },
    { type: "divider", label: "Divider" },
    { type: "dynamic", label: "Dynamic" },
  ];

  const generatedHtml = blocksToHtml(blocks, mergeFields);

  if (templateLoading) {
    return (
      <div className="op-page">
        <div className="op-page-header">
          <Skeleton width={240} height={28} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Skeleton height={48} />
          <Skeleton height={400} />
        </div>
      </div>
    );
  }

  return (
    <div className="op-page">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" style={{ fontSize: 12, color: "var(--op-muted)", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
        <Link to="/marketing/templates" style={{ color: "var(--op-muted)", textDecoration: "none" }}>Templates</Link>
        <span>›</span>
        <span style={{ color: "var(--op-text)" }}>{isNew ? "New Template" : templateName}</span>
      </nav>

      {/* Header */}
      <div className="op-page-header" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1 }}>
          <input
            className="op-input"
            value={templateName}
            onChange={e => setTemplateName(e.target.value)}
            style={{ fontWeight: 700, fontSize: 18, maxWidth: 320, border: "1px solid transparent", background: "transparent" }}
            onFocus={e => (e.currentTarget.style.border = "1px solid var(--op-border)")}
            onBlur={e => (e.currentTarget.style.border = "1px solid transparent")}
            aria-label="Template name"
          />
          <select
            className="op-input"
            value={templateCategory}
            onChange={e => setTemplateCategory(e.target.value)}
            style={{ maxWidth: 160, fontSize: 13 }}
            aria-label="Template category"
          >
            <option value="newsletter">Newsletter</option>
            <option value="promotional">Promotional</option>
            <option value="transactional">Transactional</option>
            <option value="event">Event Invite</option>
          </select>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate("/marketing/templates")}>Cancel</button>
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={() => setShowPreview(true)}
            title="Preview as a specific contact"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: 4 }}>
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            Preview as Contact
          </button>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={handleSave}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? "Saving…" : "Save Template"}
          </button>
        </div>
      </div>

      {/* Subject line */}
      <div className="op-section-card" style={{ padding: "12px 16px", marginBottom: 16 }}>
        <label className="op-form-label" style={{ marginBottom: 4 }}>Subject Line</label>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            className="op-input"
            value={subject}
            onChange={e => setSubject(e.target.value)}
            placeholder="Enter email subject…"
            style={{ flex: 1 }}
          />
          <EmailMergeTagPicker
            fields={mergeFields}
            onInsert={tag => setSubject(s => s + tag)}
          />
        </div>
      </div>

      {/* Tab bar */}
      <div style={{ display: "flex", gap: 0, marginBottom: 16, borderBottom: "1px solid var(--op-border)" }}>
        {(["edit", "html"] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: "8px 18px",
              background: "none",
              border: "none",
              borderBottom: activeTab === tab ? "2px solid var(--op-accent, var(--op-accent-dk))" : "2px solid transparent",
              color: activeTab === tab ? "var(--op-accent, var(--op-accent-dk))" : "var(--op-muted)",
              fontWeight: activeTab === tab ? 600 : 400,
              fontSize: 13,
              cursor: "pointer",
              marginBottom: -1,
            }}
          >
            {tab === "edit" ? "Visual Editor" : "HTML Preview"}
          </button>
        ))}
      </div>

      {activeTab === "html" ? (
        <div className="op-section-card" style={{ padding: 16 }}>
          <pre style={{ fontSize: 12, overflowX: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all", color: "var(--op-text)", margin: 0 }}>
            {generatedHtml}
          </pre>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 300px", gap: 16 }}>
          {/* Canvas */}
          <div>
            {/* Block palette + merge tag toolbar */}
            <div className="op-section-card" style={{ padding: "10px 16px", marginBottom: 12 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginRight: 4 }}>Add:</span>
                {BLOCK_TYPES.map(({ type, label }) => (
                  <button
                    key={type}
                    className="op-btn op-btn--ghost op-btn--sm"
                    onClick={() => {
                      const b = newBlock(type);
                      setBlocks(bs => [...bs, b]);
                      setSelectedId(b.id);
                    }}
                  >
                    + {label}
                  </button>
                ))}
                <div style={{ marginLeft: "auto" }}>
                  <EmailMergeTagPicker fields={mergeFields} onInsert={insertMergeTag} />
                </div>
              </div>
            </div>

            {/* Inline preview toggle */}
            {inlinePreviewContact && (
              <div style={{ marginBottom: 8, padding: "6px 12px", background: "var(--op-bg)", borderRadius: 6, display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                <span style={{ color: "var(--op-muted)" }}>Previewing as:</span>
                <strong>{[inlinePreviewContact.firstName, inlinePreviewContact.lastName].filter(Boolean).join(" ") || inlinePreviewContact.email}</strong>
                <button
                  className="op-btn op-btn--ghost op-btn--sm"
                  style={{ marginLeft: "auto", fontSize: 11 }}
                  onClick={() => setInlinePreviewContact(null)}
                >
                  Clear
                </button>
              </div>
            )}

            {/* Email canvas */}
            <div
              className="op-section-card"
              style={{ padding: 16, minHeight: 400, background: "var(--op-gray-50)" }}
              onDragOver={e => e.preventDefault()}
            >
              {blocks.map((block, idx) => (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragEnter={() => setDragOverIdx(idx)}
                  onDragEnd={() => {
                    if (dragIdx !== null && dragOverIdx !== null && dragIdx !== dragOverIdx) {
                      moveBlock(dragIdx, dragOverIdx);
                    }
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  style={{
                    opacity: dragIdx === idx ? 0.4 : 1,
                    outline: dragOverIdx === idx && dragIdx !== idx ? "2px dashed var(--op-accent, var(--op-accent-dk))" : "none",
                    borderRadius: 4,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 4 }}>
                    <span
                      style={{ cursor: "grab", color: "#aaa", paddingTop: 10, fontSize: 16, userSelect: "none" }}
                      title="Drag to reorder"
                    >⠿</span>
                    <div style={{ flex: 1 }}>
                      <BlockPreview
                        block={block}
                        selected={selectedId === block.id}
                        previewContact={inlinePreviewContact}
                        mergeFields={mergeFields}
                        onClick={() => setSelectedId(block.id)}
                      />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2, paddingTop: 8 }}>
                      <button
                        className="op-btn op-btn--ghost op-btn--sm"
                        style={{ padding: "2px 5px", fontSize: 11 }}
                        onClick={() => duplicateBlock(block.id)}
                        aria-label="Duplicate block"
                        title="Duplicate"
                      >⧉</button>
                      <button
                        className="op-btn op-btn--ghost op-btn--sm"
                        style={{ color: "var(--op-danger, var(--op-danger))", padding: "2px 5px" }}
                        onClick={() => removeBlock(block.id)}
                        aria-label="Remove block"
                        title="Remove"
                      ><X size={14} /></button>
                    </div>
                  </div>
                </div>
              ))}
              {blocks.length === 0 && (
                <div style={{ textAlign: "center", color: "#aaa", padding: "60px 0" }}>
                  Add blocks from the palette above
                </div>
              )}
            </div>
          </div>

          {/* Properties panel */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Block editor */}
            <div className="op-section-card" style={{ padding: 16 }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600 }}>
                {selectedBlock ? `Edit ${selectedBlock.type === "dynamic" ? "Dynamic Block" : selectedBlock.type}` : "Select a block to edit"}
              </h3>

              {selectedBlock && selectedBlock.type === "dynamic" && (
                <DynamicBlockEditor
                  block={selectedBlock}
                  onChange={patch => updateBlock(selectedBlock.id, patch)}
                />
              )}

              {selectedBlock && selectedBlock.type !== "divider" && selectedBlock.type !== "dynamic" && (
                <div className="op-form-group">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                    <label className="op-form-label" style={{ margin: 0 }}>Content</label>
                    <EmailMergeTagPicker
                      fields={mergeFields}
                      onInsert={tag => updateBlock(selectedBlock.id, { content: selectedBlock.content + tag })}
                    />
                  </div>
                  {selectedBlock.type === "text" ? (
                    <textarea
                      className="op-input"
                      rows={6}
                      value={selectedBlock.content}
                      onChange={e => updateBlock(selectedBlock.id, { content: e.target.value })}
                    />
                  ) : (
                    <input
                      className="op-input"
                      value={selectedBlock.content}
                      onChange={e => updateBlock(selectedBlock.id, { content: e.target.value })}
                    />
                  )}
                </div>
              )}

              {!selectedBlock && (
                <p style={{ fontSize: 12, color: "var(--op-muted)", margin: 0 }}>
                  Click a block in the canvas to edit its content.
                </p>
              )}
            </div>

            {/* Merge fields manager */}
            <div className="op-section-card" style={{ padding: 16 }}>
              <h3 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 600 }}>Merge Fields</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {mergeFields.map(f => (
                  <div key={f.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                    <code style={{ fontSize: 11, color: "var(--op-accent)", background: "var(--op-bg)", padding: "1px 5px", borderRadius: 4, flexShrink: 0 }}>
                      {f.key}
                    </code>
                    <input
                      className="op-input"
                      style={{ fontSize: 11, padding: "3px 6px", flex: 1 }}
                      value={f.defaultValue}
                      onChange={e => setMergeFields(fs => fs.map(mf => mf.key === f.key ? { ...mf, defaultValue: e.target.value } : mf))}
                      placeholder="Default value"
                      title={`Default for ${f.label}`}
                    />
                  </div>
                ))}
              </div>
              <p style={{ fontSize: 11, color: "var(--op-muted)", margin: "8px 0 0" }}>
                Default values are used when a contact field is empty.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Preview-as-contact panel */}
      {showPreview && (
        <PreviewAsContactPanel
          templateId={templateId ?? "new"}
          blocks={blocks}
          mergeFields={mergeFields}
          subject={subject}
          onClose={() => setShowPreview(false)}
        />
      )}
    </div>
  );
}
import React, { useState, useEffect, useRef } from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface MergeField {
  key: string;
  label: string;
  defaultValue?: string;
}

export const DEFAULT_MERGE_FIELDS: MergeField[] = [
  { key: "{{first_name}}",      label: "First Name",      defaultValue: "Friend" },
  { key: "{{last_name}}",       label: "Last Name",       defaultValue: "" },
  { key: "{{full_name}}",       label: "Full Name",       defaultValue: "Valued Customer" },
  { key: "{{email}}",           label: "Email",           defaultValue: "user@example.com" },
  { key: "{{company}}",         label: "Company",         defaultValue: "Your Company" },
  { key: "{{title}}",           label: "Job Title",       defaultValue: "" },
  { key: "{{unsubscribe_url}}", label: "Unsubscribe URL", defaultValue: "#unsubscribe" },
];

interface EmailMergeTagPickerProps {
  fields?: MergeField[];
  onInsert: (tag: string) => void;
  /** Button label override */
  label?: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function EmailMergeTagPicker({
  fields = DEFAULT_MERGE_FIELDS,
  onInsert,
  label = "Merge Tag",
}: EmailMergeTagPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    }
    if (open) document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  const filtered = search.trim()
    ? fields.filter(
        (f) =>
          f.label.toLowerCase().includes(search.toLowerCase()) ||
          f.key.toLowerCase().includes(search.toLowerCase())
      )
    : fields;

  function handleInsert(tag: string) {
    onInsert(tag);
    setOpen(false);
    setSearch("");
  }

  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button
        className="op-btn op-btn--ghost op-btn--sm"
        onClick={() => setOpen((o) => !o)}
        title="Insert merge tag"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          style={{ marginRight: 4 }}
        >
          <path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18" />
        </svg>
        {label}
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
            minWidth: 240,
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: "8px 12px",
              fontSize: 11,
              fontWeight: 700,
              color: "var(--op-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              borderBottom: "1px solid var(--op-border)",
            }}
          >
            Contact Fields
          </div>

          {/* Search */}
          {fields.length > 5 && (
            <div style={{ padding: "6px 10px", borderBottom: "1px solid var(--op-border)" }}>
              <input
                type="search"
                className="op-input"
                placeholder="Search tags…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ fontSize: 12, padding: "4px 8px" }}
                autoFocus
              />
            </div>
          )}

          {/* Tag list */}
          <div style={{ maxHeight: 240, overflowY: "auto" }}>
            {filtered.length === 0 ? (
              <div
                style={{
                  padding: "12px",
                  fontSize: 12,
                  color: "var(--op-muted)",
                  textAlign: "center",
                }}
              >
                No tags found
              </div>
            ) : (
              filtered.map((f) => (
                <button
                  key={f.key}
                  role="option"
                  aria-selected={false}
                  onClick={() => handleInsert(f.key)}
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
                  onMouseEnter={(e) => (e.currentTarget.style.background = "var(--op-bg)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                >
                  <span>{f.label}</span>
                  <code
                    style={{
                      fontSize: 11,
                      color: "var(--op-accent)",
                      background: "var(--op-bg)",
                      padding: "1px 5px",
                      borderRadius: 4,
                      flexShrink: 0,
                    }}
                  >
                    {f.key}
                  </code>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}


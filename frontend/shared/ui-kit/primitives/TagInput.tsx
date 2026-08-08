import React, { useRef, useState } from "react";
import { X, Plus } from "lucide-react";

export interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  maxTags?: number;
  disabled?: boolean;
  "aria-label"?: string;
}

const chipStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  background: "var(--op-badge-neutral-bg)",
  border: "1px solid var(--op-border)",
  color: "var(--op-text)",
  borderRadius: "var(--op-radius-sm)",
  fontSize: "var(--op-text-xs)",
  fontWeight: 500,
  padding: "2px 8px",
  whiteSpace: "nowrap",
};

const removeBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  border: "none",
  background: "transparent",
  color: "var(--op-muted)",
  cursor: "pointer",
  padding: 0,
  lineHeight: 1,
};

const suggestionStyle: React.CSSProperties = {
  display: "inline-block",
  border: "none",
  background: "var(--op-gray-50)",
  borderColor: "var(--op-border)",
  color: "var(--op-secondary)",
  borderRadius: "var(--op-radius-sm)",
  fontSize: "var(--op-text-xs)",
  padding: "2px 8px",
  cursor: "pointer",
};

export function TagInput({
  value,
  onChange,
  placeholder,
  suggestions = [],
  maxTags = 20,
  disabled = false,
  "aria-label": ariaLabel,
}: TagInputProps) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function addTag(raw: string) {
    const tag = raw.trim().replace(/\s+/g, "-");
    if (!tag) return;
    if (value.length >= maxTags) return;
    if (value.some(v => v.toLowerCase() === tag.toLowerCase())) {
      setDraft("");
      return;
    }
    onChange([...value, tag]);
    setDraft("");
  }

  function removeTag(tag: string) {
    onChange(value.filter(v => v !== tag));
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === "Backspace" && !draft && value.length > 0) {
      removeTag(value[value.length - 1]!);
    }
  }

  const visibleSuggestions = suggestions
    .filter(s => !value.some(v => v.toLowerCase() === s.toLowerCase()))
    .slice(0, 6);

  return (
    <div
      style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}
      onClick={() => inputRef.current?.focus()}
    >
      <div
        className="op-input"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 4,
          minHeight: 34,
          cursor: "text",
          paddingTop: 2,
          paddingBottom: 2,
        }}
      >
        {value.map(tag => (
          <span key={tag} style={chipStyle}>
            {tag}
            <button
              type="button"
              style={removeBtnStyle}
              aria-label={`Remove tag ${tag}`}
              disabled={disabled}
              onClick={(e) => { e.stopPropagation(); removeTag(tag); }}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={draft}
          disabled={disabled}
          aria-label={ariaLabel ?? "Tags"}
          placeholder={value.length === 0 ? (placeholder ?? "Add tags…") : undefined}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => { if (draft.trim()) addTag(draft); }}
          style={{
            flex: 1,
            minWidth: 80,
            border: "none",
            outline: "none",
            background: "transparent",
            fontFamily: "inherit",
            fontSize: "var(--op-text-sm)",
            color: "var(--op-text)",
            padding: 0,
          }}
        />
        {draft.trim() && value.length < maxTags && (
          <button
            type="button"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
              border: "none",
              background: "transparent",
              color: "var(--op-accent)",
              cursor: "pointer",
              fontSize: "var(--op-text-xs)",
              fontWeight: 600,
            }}
            onMouseDown={(e) => { e.preventDefault(); addTag(draft); }}
          >
            <Plus size={12} /> Add
          </button>
        )}
      </div>
      {visibleSuggestions.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {visibleSuggestions.map(s => (
            <button
              key={s}
              type="button"
              style={suggestionStyle}
              disabled={disabled}
              onMouseDown={(e) => { e.preventDefault(); addTag(s); }}
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

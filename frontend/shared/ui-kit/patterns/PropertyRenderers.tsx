import React from "react";
import { sanitizeHtml } from "../../utils/sanitizeHtml";
import type { FieldDefinition, FieldType } from "./ObjectWorkspace";

export interface PropertyRendererProps {
  value: unknown;
  fieldConfig: FieldDefinition;
  onChange?: (value: unknown) => void;
}

export type PropertyRendererComponent = React.FC<PropertyRendererProps>;

const textStyle: React.CSSProperties = {
  fontSize: "var(--op-text-sm)",
  color: "var(--op-text-primary)",
  lineHeight: 1.5,
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const labelStyle: React.CSSProperties = {
  fontSize: "var(--op-text-xs)",
  color: "var(--op-text-tertiary)",
  fontWeight: 500,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  marginBottom: 2,
};

function FieldWrapper({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={labelStyle}>{label}</div>
      {children}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      aria-label="Copy to clipboard"
      style={{
        background: "none", border: "1px solid var(--op-border-light)",
        borderRadius: "var(--op-radius-sm)", cursor: "pointer",
        fontSize: "var(--op-text-xs)", padding: "0 4px",
        color: "var(--op-text-tertiary)", marginLeft: 6,
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export function TextRenderer({ value, fieldConfig, onChange }: PropertyRendererProps) {
  const text = value === null || value === undefined ? "\u2014" : String(value);
  return (
    <FieldWrapper label={fieldConfig.label}>
      <div style={{ ...textStyle, display: "flex", alignItems: "center" }}>
        <span>{text}</span>
        {onChange ? (
          <input
            value={text === "\u2014" ? "" : text}
            onChange={(e) => onChange(e.target.value)}
            style={{
              background: "var(--op-surface-input)", border: "1px solid var(--op-border)",
              borderRadius: "var(--op-radius-sm)", padding: "2px 6px",
              fontSize: "inherit", color: "inherit", width: "100%",
            }}
          />
        ) : (
          <CopyButton text={text} />
        )}
      </div>
    </FieldWrapper>
  );
}

export function NumberRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const formatted = value === null || value === undefined
    ? "\u2014"
    : Number(value).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return (
    <FieldWrapper label={fieldConfig.label}>
      <div style={textStyle}>{formatted}</div>
    </FieldWrapper>
  );
}

export function DateRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const formatted = value === null || value === undefined
    ? "\u2014"
    : new Date(String(value)).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  return (
    <FieldWrapper label={fieldConfig.label}>
      <div style={textStyle}>{formatted}</div>
    </FieldWrapper>
  );
}

export function DateTimeRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const formatted = value === null || value === undefined
    ? "\u2014"
    : new Date(String(value)).toLocaleString(undefined, {
        year: "numeric", month: "short", day: "numeric",
        hour: "2-digit", minute: "2-digit",
        timeZoneName: "short",
      });
  return (
    <FieldWrapper label={fieldConfig.label}>
      <div style={textStyle}>{formatted}</div>
    </FieldWrapper>
  );
}

export function CurrencyRenderer({ value, fieldConfig }: PropertyRendererProps) {
  if (value === null || value === undefined) {
    return (
      <FieldWrapper label={fieldConfig.label}>
        <div style={textStyle}>\u2014</div>
      </FieldWrapper>
    );
  }
  let amount: number;
  let currency = "USD";
  if (typeof value === "object" && value !== null) {
    const v = value as { amount?: unknown; currency?: string };
    amount = Number(v.amount ?? 0);
    currency = v.currency ?? "USD";
  } else {
    amount = Number(value);
  }
  const formatted = new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
  return (
    <FieldWrapper label={fieldConfig.label}>
      <div style={textStyle}>{formatted}</div>
    </FieldWrapper>
  );
}

const badgeColors: Record<string, string> = {
  active: "var(--op-status-active)",
  inactive: "var(--op-text-tertiary)",
  draft: "var(--op-status-warning)",
  pending: "var(--op-status-warning)",
  approved: "var(--op-status-success)",
  rejected: "var(--op-status-danger)",
  archived: "var(--op-text-tertiary)",
  closed: "var(--op-text-tertiary)",
  open: "var(--op-status-info)",
  new: "var(--op-status-info)",
  won: "var(--op-status-success)",
  lost: "var(--op-status-danger)",
  critical: "var(--op-status-danger)",
};

export function SelectRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const label = value === null || value === undefined ? "\u2014" : String(value);
  const color = badgeColors[label.toLowerCase()] ?? "var(--op-text-tertiary)";
  return (
    <FieldWrapper label={fieldConfig.label}>
      <span style={{
        display: "inline-flex", alignItems: "center", gap: 4,
        padding: "1px 8px", borderRadius: "var(--op-radius-full)",
        fontSize: "var(--op-text-xs)", fontWeight: 500,
        color, background: `${color}18`,
        border: `1px solid ${color}30`,
      }}>
        {label}
      </span>
    </FieldWrapper>
  );
}

export function MultiSelectRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const items = Array.isArray(value) ? value.map(String) : [];
  if (items.length === 0) {
    return (
      <FieldWrapper label={fieldConfig.label}>
        <div style={textStyle}>\u2014</div>
      </FieldWrapper>
    );
  }
  return (
    <FieldWrapper label={fieldConfig.label}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
        {items.map((item) => (
          <span key={item} style={{
            padding: "1px 8px", borderRadius: "var(--op-radius-full)",
            fontSize: "var(--op-text-xs)", fontWeight: 500,
            color: "var(--op-text-secondary)", background: "var(--op-bg)",
            border: "1px solid var(--op-border-light)",
          }}>
            {item}
          </span>
        ))}
      </div>
    </FieldWrapper>
  );
}

export function EmailRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const email = value === null || value === undefined ? null : String(value);
  return (
    <FieldWrapper label={fieldConfig.label}>
      {email ? (
        <a href={`mailto:${email}`} style={{ ...textStyle, color: "var(--op-accent)", textDecoration: "none" }}>
          {email}
        </a>
      ) : (
        <div style={textStyle}>\u2014</div>
      )}
    </FieldWrapper>
  );
}

export function PhoneRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const phone = value === null || value === undefined ? null : String(value);
  return (
    <FieldWrapper label={fieldConfig.label}>
      {phone ? (
        <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} style={{ ...textStyle, color: "var(--op-accent)", textDecoration: "none" }}>
          {phone}
        </a>
      ) : (
        <div style={textStyle}>\u2014</div>
      )}
    </FieldWrapper>
  );
}

export function URLRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const url = value === null || value === undefined ? null : String(value);
  return (
    <FieldWrapper label={fieldConfig.label}>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" style={{ ...textStyle, color: "var(--op-accent)", textDecoration: "none" }}>
          {url}
        </a>
      ) : (
        <div style={textStyle}>\u2014</div>
      )}
    </FieldWrapper>
  );
}

export function AvatarRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const name = value === null || value === undefined ? null : String(value);
  const initials = name ? name.split(" ").map((s) => s[0]).join("").slice(0, 2).toUpperCase() : "?";
  return (
    <FieldWrapper label={fieldConfig.label}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
        <div style={{
          width: 24, height: 24, borderRadius: "var(--op-radius-full)",
          background: "var(--op-accent)", color: "white",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "var(--op-text-xs)", fontWeight: 600,
        }}>
          {initials}
        </div>
        <span style={textStyle}>{name ?? "\u2014"}</span>
      </div>
    </FieldWrapper>
  );
}

export function RichTextRenderer({ value, fieldConfig }: PropertyRendererProps) {
  const html = value === null || value === undefined ? "" : String(value);
  if (!html) {
    return (
      <FieldWrapper label={fieldConfig.label}>
        <div style={textStyle}>\u2014</div>
      </FieldWrapper>
    );
  }
  return (
    <FieldWrapper label={fieldConfig.label}>
      <div
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
        style={{ ...textStyle, lineHeight: 1.6 }}
      />
    </FieldWrapper>
  );
}

export function RelationRenderer({ value, fieldConfig }: PropertyRendererProps) {
  let display = value === null || value === undefined ? "" : String(value);
  let target = "";
  if (typeof value === "object" && value !== null) {
    const v = value as { id?: unknown; label?: unknown };
    display = v.label !== undefined && v.label !== null ? String(v.label) : v.id !== undefined ? String(v.id) : "";
    target = v.id !== undefined && v.id !== null ? String(v.id) : display;
  }
  if (!display) {
    return (
      <FieldWrapper label={fieldConfig.label}>
        <div style={textStyle}>\u2014</div>
      </FieldWrapper>
    );
  }
  return (
    <FieldWrapper label={fieldConfig.label}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <span style={{
          display: "inline-flex", alignItems: "center", gap: 4,
          padding: "1px 8px", borderRadius: "var(--op-radius-full)",
          fontSize: "var(--op-text-xs)", fontWeight: 500,
          color: "var(--op-accent)", background: "var(--op-accent)18",
          border: "1px solid var(--op-accent)30",
        }}>
          {display}
        </span>
        {target !== display && <CopyButton text={target} />}
      </div>
    </FieldWrapper>
  );
}

export function BooleanRenderer({ value, fieldConfig }: PropertyRendererProps) {
  return (
    <FieldWrapper label={fieldConfig.label}>
      <span style={textStyle}>
        {value === true ? "Yes" : value === false ? "No" : "\u2014"}
      </span>
    </FieldWrapper>
  );
}

export const BuiltInRenderers: Partial<Record<FieldType, PropertyRendererComponent>> = {
  text: TextRenderer,
  number: NumberRenderer,
  date: DateRenderer,
  datetime: DateTimeRenderer,
  status: SelectRenderer,
  currency: CurrencyRenderer,
  user: AvatarRenderer,
  boolean: BooleanRenderer,
  select: SelectRenderer,
  multi_select: MultiSelectRenderer,
  url: URLRenderer,
  email: EmailRenderer,
  phone: PhoneRenderer,
  relation: RelationRenderer,
  formula: TextRenderer,
  rich_text: RichTextRenderer,
};

export function resolveRenderer(field: FieldDefinition): PropertyRendererComponent | undefined {
  if (field.render) return undefined;
  const Renderer = BuiltInRenderers[field.type];
  if (Renderer) return Renderer;
  return TextRenderer;
}

/**
 * Statically-dispatched renderer (no dynamic component lookup) so the
 * React Compiler can memoize it safely.
 */
export function ResolvedPropertyValue({ value, fieldConfig }: PropertyRendererProps) {
  switch (fieldConfig.type) {
    case "number": return <NumberRenderer value={value} fieldConfig={fieldConfig} />;
    case "date": return <DateRenderer value={value} fieldConfig={fieldConfig} />;
    case "datetime": return <DateTimeRenderer value={value} fieldConfig={fieldConfig} />;
    case "status": return <SelectRenderer value={value} fieldConfig={fieldConfig} />;
    case "currency": return <CurrencyRenderer value={value} fieldConfig={fieldConfig} />;
    case "user": return <AvatarRenderer value={value} fieldConfig={fieldConfig} />;
    case "boolean": return <BooleanRenderer value={value} fieldConfig={fieldConfig} />;
    case "select": return <SelectRenderer value={value} fieldConfig={fieldConfig} />;
    case "multi_select": return <MultiSelectRenderer value={value} fieldConfig={fieldConfig} />;
    case "url": return <URLRenderer value={value} fieldConfig={fieldConfig} />;
    case "email": return <EmailRenderer value={value} fieldConfig={fieldConfig} />;
    case "phone": return <PhoneRenderer value={value} fieldConfig={fieldConfig} />;
    case "relation": return <RelationRenderer value={value} fieldConfig={fieldConfig} />;
    case "formula": return <TextRenderer value={value} fieldConfig={fieldConfig} />;
    case "rich_text": return <RichTextRenderer value={value} fieldConfig={fieldConfig} />;
    case "text":
    default: return <TextRenderer value={value} fieldConfig={fieldConfig} />;
  }
}

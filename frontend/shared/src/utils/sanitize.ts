import DOMPurify from "dompurify";

// Canonical client-side HTML allowlist. Mirrors the server-side article
// sanitizer so content survives round-trips (knowledge articles, comments,
// extension previews) while scripts, event handlers, style attributes,
// iframes, and embeds are always stripped.
const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr",
  "ul", "ol", "li",
  "blockquote", "pre", "code",
  "strong", "em", "u", "s", "span",
  "a", "img",
  "table", "thead", "tbody", "tr", "th", "td",
];

const ALLOWED_ATTR = [
  "href", "title", "target", "rel",
  "src", "alt", "width", "height",
  "colspan", "rowspan",
  "class",
];

export function safeHtml(html: string): string {
  if (!html) return "";
  // No DOM at SSR time — nothing can be sanitized; callers must not render
  // untrusted HTML server-side.
  if (typeof window === "undefined") return html;
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}

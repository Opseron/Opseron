/**
 * Shared HTML sanitizer for any rich content rendered via
 * dangerouslySetInnerHTML. Re-exports the canonical allowlist-based
 * implementation (see ../src/utils/sanitize.ts) so existing callers keep
 * working and the whole tree sanitizes to one policy.
 *
 * Usage:
 *   import { sanitizeHtml } from "@shared/utils/sanitizeHtml";
 *   <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(value) }} />
 */
export { safeHtml, safeHtml as sanitizeHtml, safeHtml as default } from "../src/utils/sanitize";

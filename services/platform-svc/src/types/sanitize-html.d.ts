/**
 * Minimal type declaration for sanitize-html (the package ships no types and
 * @types/sanitize-html is not installed). Only the options surface used by
 * this service is declared; unknown options fall through at runtime.
 */
declare module "sanitize-html" {
  interface SanitizeOptions {
    allowedTags?: string[] | false;
    allowedAttributes?: Record<string, string[] | false> | false;
    allowedSchemes?: string[];
    disallowedTagsMode?: "discard" | "escape" | "recursiveEscape";
  }

  function sanitizeHtml(dirty: string, options?: SanitizeOptions): string;

  export = sanitizeHtml;
}

/**
 * Data classification heuristic (P1 R07).
 *
 * Classifies a payload's sensitivity from its field names. This is a
 * heuristic, defense-in-depth layer only — it never blocks or rewrites data,
 * it labels. Callers (e.g. export routes) can use the level to warn/log when
 * restricted data crosses a boundary.
 *
 * Levels:
 *   - "restricted":    direct PII / credentials (email, phone, iban, card,
 *                      passport, national_id, ssn, salary, bank, …)
 *   - "confidential":  financial figures (amount, total, revenue, price, …)
 *   - "internal":      everything else (default)
 *   - "public":        reserved for explicit allowlists (none yet — heuristic
 *                      can't prove publicity, so nothing is ever promoted)
 *
 * Keys are matched case-insensitively in both snake_case and camelCase
 * ("contactEmail" and "contact_email" are both detected).
 */

export type ClassificationLevel = "public" | "internal" | "confidential" | "restricted";

export interface ClassificationResult {
  level: ClassificationLevel;
  /** Payload keys whose values are classified as restricted PII. */
  piiFields: string[];
}

// Token boundaries: start of key, separator (_, -, .) or camelCase transition.
// Matched against the normalized (lowercased, camelCase-split) key.
const RESTRICTED_KEY_RE = /(^|_|-|\.)(email|emails|phone|phones|mobile|phone_number|phonenumber|iban|card|card_number|cardnumber|cc_number|passport|national_id|nationalid|ssn|sin|salary|bank|bank_account|bankaccount|swift|bic|tax_id)(_|-|\.|$)/;
const CONFIDENTIAL_KEY_RE = /(^|_|-|\.)(amount|amounts|total|totals|revenue|revenues|price|prices|subtotal|sub_total|balance|income)(_|-|\.|$)/;

function normalizeKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .toLowerCase();
}

/**
 * Classify a payload's sensitivity from its field names.
 *
 * `restricted` (highest) wins over `confidential`; `confidential` wins over
 * `internal`. Returns the matched restricted keys as `piiFields`.
 */
export function classifyPayload(payload: Record<string, unknown>): ClassificationResult {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { level: "internal", piiFields: [] };
  }

  let level: ClassificationLevel = "internal";
  const piiFields: string[] = [];

  for (const [key] of Object.entries(payload)) {
    const normalized = normalizeKey(key);
    if (RESTRICTED_KEY_RE.test(normalized)) {
      piiFields.push(key);
      level = "restricted";
    } else if (level !== "restricted" && CONFIDENTIAL_KEY_RE.test(normalized)) {
      level = "confidential";
    }
  }

  return { level, piiFields };
}

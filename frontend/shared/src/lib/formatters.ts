import i18n from "../i18n.js";
import { SUPPORTED_LANGUAGES } from "../i18n.js";

function getCurrentLocale(): string {
  const lang = i18n.language?.split("-")[0] || "en";
  return SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.locale ?? "en-US";
}

/**
 * Format a date using the current i18n locale.
 */
export function formatDate(
  date: Date | string | null | undefined,
  options?: Intl.DateTimeFormatOptions
): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(
    getCurrentLocale(),
    options ?? { dateStyle: "medium" }
  ).format(d);
}

/**
 * Format a number using the current i18n locale.
 */
export function formatNumber(
  value: number | string | null | undefined,
  options?: Intl.NumberFormatOptions
): string {
  if (value === null || value === undefined || value === "") return "";
  const n = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(n)) return "";
  return new Intl.NumberFormat(getCurrentLocale(), options).format(n);
}

/**
 * Format a currency value using the current i18n locale.
 */
export function formatCurrency(
  value: number | string | null | undefined,
  currency = "USD"
): string {
  if (value === null || value === undefined || value === "") return "";
  const n = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(n)) return "";
  return new Intl.NumberFormat(getCurrentLocale(), {
    style: "currency",
    currency,
  }).format(n);
}

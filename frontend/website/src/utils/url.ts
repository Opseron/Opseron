import type { Locale } from "../i18n/locales";
import { DEFAULT_LOCALE, SITE } from "../i18n/locales";

export const SITE_URL = SITE.url.replace(/\/$/, "");

/** Build a site-internal path for a locale (en → root, others → /xx/). */
export function localizedPath(locale: Locale, path = "/"): string {
  // Absolute URLs, mailto:, and same-page anchors pass through untouched.
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(path) || path.startsWith("mailto:") || path.startsWith("#")) {
    return path;
  }
  const clean = path.startsWith("/") ? path : `/${path}`;
  // File endpoints (rss.xml, robots.txt) and anchor/query URLs keep no trailing slash.
  const last = clean.split("/").pop() ?? "";
  const isFile = /\.[a-z0-9]+$/i.test(last) || last.includes("#") || last.includes("?");
  if (isFile) {
    return locale === DEFAULT_LOCALE ? clean : `/${locale}${clean}`;
  }
  const withSlash = clean.endsWith("/") ? clean : `${clean}/`;
  if (locale === DEFAULT_LOCALE) return withSlash;
  return `/${locale}${withSlash}`;
}

/** Absolute URL for a locale path (canonical, hreflang, og). */
export function canonicalUrl(locale: Locale, path = "/"): string {
  return new URL(localizedPath(locale, path), SITE_URL).toString();
}

/** Relative URL for hreflang alternates: /, /fr/, /de/, ... */
export function alternatePath(locale: Locale, path = "/"): string {
  return localizedPath(locale, path);
}
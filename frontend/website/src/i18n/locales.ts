export type Locale = "en" | "fr" | "de" | "es" | "zh" | "ar";

export interface LocaleInfo {
  code: Locale;
  /** BCP-47 tag for html lang / hreflang */
  bcp47: string;
  /** Native name shown in the language switcher */
  nativeName: string;
  /** English name shown in the language switcher */
  name: string;
  dir: "ltr" | "rtl";
  /** Font family stacks (variable names come from tokens.css) */
  fontStack: string;
  /** ISO 3166-1 alpha-2 country for flags / region hint */
  flag: string;
  /** Show this locale as fully translated */
  complete: boolean;
}

export const LOCALES: LocaleInfo[] = [
  {
    code: "en",
    bcp47: "en",
    nativeName: "English",
    name: "English",
    dir: "ltr",
    fontStack: "var(--op-font-display), var(--op-font-body)",
    flag: "US",
    complete: true,
  },
  {
    code: "fr",
    bcp47: "fr",
    nativeName: "Français",
    name: "French",
    dir: "ltr",
    fontStack: "var(--op-font-display), var(--op-font-body)",
    flag: "FR",
    complete: true,
  },
  {
    code: "de",
    bcp47: "de",
    nativeName: "Deutsch",
    name: "German",
    dir: "ltr",
    fontStack: "var(--op-font-display), var(--op-font-body)",
    flag: "DE",
    complete: true,
  },
  {
    code: "es",
    bcp47: "es",
    nativeName: "Español",
    name: "Spanish",
    dir: "ltr",
    fontStack: "var(--op-font-display), var(--op-font-body)",
    flag: "ES",
    complete: true,
  },
  {
    code: "zh",
    bcp47: "zh-CN",
    nativeName: "中文",
    name: "Chinese",
    dir: "ltr",
    fontStack: "var(--op-font-display), var(--op-font-body)",
    flag: "CN",
    complete: true,
  },
  {
    code: "ar",
    bcp47: "ar",
    nativeName: "العربية",
    name: "Arabic",
    dir: "rtl",
    fontStack: "var(--op-font-display), var(--op-font-body)",
    flag: "MA",
    complete: true,
  },
];

export const DEFAULT_LOCALE: Locale = "en";
export const ALL_LOCALES: Locale[] = LOCALES.map((l) => l.code);

export function localeInfo(code: Locale): LocaleInfo {
  return LOCALES.find((l) => l.code === code) ?? LOCALES[0];
}

// ── Site-wide configuration ──────────────────────────────────────────────────
export const SITE = {
  url: "https://opseron.com",
  name: "Opseron",
  legalName: "Opseron Technologies",
  tagline: "The enterprise operating system",
  email: "hello@opseron.com",
  salesEmail: "sales@opseron.com",
  appUrl: "https://app.opseron.com",
  repoUrl: "https://github.com/init-abdellm/opseron",
  founded: 2024,
  locale: DEFAULT_LOCALE,
} as const;

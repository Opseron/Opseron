import type { Locale, PageContent, SiteContent } from "../types";
import { DEFAULT_LOCALE } from "../locales";
import { uiFor } from "../ui";
import en from "./en";
import fr from "./fr";
import de from "./de";
import es from "./es";
import zh from "./zh";
import ar from "./ar";

export const CONTENT: Record<Locale, PageContent> = { en, fr, de, es, zh, ar };

export function contentFor(locale?: Locale): SiteContent {
  const l = locale ?? DEFAULT_LOCALE;
  return { ...CONTENT[l], ui: uiFor(l), locale: l };
}

export type { PageContent };
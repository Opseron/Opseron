import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

// ---------------------------------------------------------------------------
// Load ALL split namespace files from locales/<lang>/<namespace>.json
// ---------------------------------------------------------------------------
type ImportMetaWithGlob = ImportMeta & {
  glob: <T = unknown>(
    pattern: string,
    options?: { eager?: boolean; import?: string }
  ) => Record<string, T>;
};

const splitModules = (import.meta as ImportMetaWithGlob).glob<Record<string, unknown>>(
  "../locales/*/**.json",
  { eager: true, import: "default" }
);

// Build per-language namespace map: { en: { nav: {...}, actions: {...}, ... } }
const splitResources: Record<string, Record<string, Record<string, unknown>>> = {};
for (const [path, translations] of Object.entries(splitModules)) {
  const match = path.match(/\.\.\/locales\/([^/]+)\/([^/]+)\.json$/);
  if (!match) continue;
  const [, lang, ns] = match;
  if (!lang || !ns) continue;
  if (!splitResources[lang]) splitResources[lang] = {};
  splitResources[lang][ns] = translations as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Build the final resources object.
//
// BACKWARD COMPATIBILITY: The entire codebase uses t("nav.home"),
// t("actions.save"), t("settings.title") etc. with the DEFAULT namespace
// ("common"). These keys live in split files (nav.json, actions.json, etc.)
// but are accessed as nested keys under "common".
//
// Strategy: merge ALL split namespace files into the "common" namespace as
// nested objects, so t("nav.home") → common.nav.home still works.
// Each namespace is ALSO registered separately for components that use
// useTranslation("dashboard"), useTranslation("widgets"), etc.
// ---------------------------------------------------------------------------
const LANG_CODES = ["en", "ar", "fr", "es", "de", "zh"];

const resources: Record<string, Record<string, Record<string, unknown>>> = {};

for (const lang of LANG_CODES) {
  const namespaces = splitResources[lang] ?? {};

  // Build merged "common" namespace: { nav: {...}, actions: {...}, common: {...}, ... }
  // This preserves t("nav.home"), t("actions.save"), t("settings.title") etc.
  const mergedCommon: Record<string, unknown> = {};
  for (const [ns, translations] of Object.entries(namespaces)) {
    // Spread the namespace content as a nested key under common
    mergedCommon[ns] = translations;
    // Spread flat keys from "common" namespace directly at root level
    // so t("common.name") AND t("name") both work.
    // IMPORTANT: Skip keys that collide with existing namespace names
    // (e.g. common.json has "settings", "actions" fragments that would
    // overwrite the full settings.json / actions.json namespaces).
    if (ns === "common") {
      for (const [key, value] of Object.entries(translations)) {
        if (!(key in mergedCommon)) {
          mergedCommon[key] = value;
        }
      }
    }
  }

  resources[lang] = {
    common: mergedCommon,
    // Also register each namespace separately for explicit useTranslation("ns") calls
    ...namespaces,
  };
}

const allNamespaces = [
  "common",
  ...new Set(
    Object.values(splitResources).flatMap((langRes) => Object.keys(langRes))
  ),
];

export const SUPPORTED_LANGUAGES = [
  { code: "en", name: "English",  dir: "ltr", locale: "en-US" },
  { code: "ar", name: "العربية",  dir: "rtl", locale: "ar-SA" },
  { code: "fr", name: "Français", dir: "ltr", locale: "fr-FR" },
  { code: "es", name: "Español",  dir: "ltr", locale: "es-ES" },
  { code: "de", name: "Deutsch",  dir: "ltr", locale: "de-DE" },
  { code: "zh", name: "中文",      dir: "ltr", locale: "zh-CN" },
] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number]["code"];

if (!i18n.isInitialized) {
  i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      resources,
      defaultNS: "common",
      ns: allNamespaces,
      fallbackLng: "en",
      interpolation: { escapeValue: false },
      detection: {
        order: ["localStorage", "navigator"],
        caches: ["localStorage"],
        lookupLocalStorage: "i18n_language",
      },
    });
}

export function setLanguage(lang: string): void {
  const supported = SUPPORTED_LANGUAGES.find((l) => l.code === lang);
  const code = supported ? lang : "en";
  const dir = supported?.dir ?? "ltr";

  i18n.changeLanguage(code);
  document.documentElement.lang = code;
  document.documentElement.dir = dir;
  localStorage.setItem("i18n_language", code);
}

// Apply persisted language to document attrs on module load
const persistedLang = localStorage.getItem("i18n_language");
if (persistedLang) {
  const supported = SUPPORTED_LANGUAGES.find((l) => l.code === persistedLang);
  if (supported) {
    document.documentElement.lang = supported.code;
    document.documentElement.dir = supported.dir;
  }
}

export default i18n;

import React from "react";
import { MemoryRouter } from "react-router-dom";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { ThemeProvider } from "../../../shared/contexts/ThemeContext";
import sidebarEn from "../../../shared/locales/en/sidebar.json";
import actionsEn from "../../../shared/locales/en/actions.json";

/** Separate i18n instance so tests never import @shared/src/i18n (broken flat en.json). */
let shellTestI18n: ReturnType<typeof i18next.createInstance> | null = null;

function getShellTestI18n(): ReturnType<typeof i18next.createInstance> {
  if (!shellTestI18n) {
    shellTestI18n = i18next.createInstance();
    shellTestI18n.use(initReactI18next).init({
      lng: "en",
      fallbackLng: "en",
      resources: {
        en: {
          sidebar: sidebarEn as Record<string, unknown>,
          actions: actionsEn as Record<string, unknown> } },
      ns: ["sidebar", "actions"],
      defaultNS: "sidebar",
      interpolation: { escapeValue: false } });
  }
  return shellTestI18n;
}

/** Wraps shell layout tests with i18n, theme, and router (matches main.tsx order). */
export function withShellTestProviders(ui: React.ReactElement): React.ReactElement {
  return (
    <I18nextProvider i18n={getShellTestI18n()}>
      <ThemeProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </ThemeProvider>
    </I18nextProvider>
  );
}

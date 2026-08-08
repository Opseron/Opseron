import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useTheme } from "@shared/contexts/ThemeContext";
import type { Theme, Density } from "@shared/contexts/ThemeContext";
import api from "@shared/lib/apiClient";
import { useUIComplexity } from "../../contexts/UIComplexityContext";
import type { UIComplexityMode } from "../../contexts/UIComplexityContext";
import type { ReactNode } from "react";

const ACCENT_COLORS = [
  { label: "Blue", value: "var(--op-accent)" },
  { label: "Indigo", value: "var(--op-chart-1)" },
  { label: "Purple", value: "var(--op-badge-purple)" },
  { label: "Green", value: "var(--op-badge-green)" },
  { label: "Teal", value: "var(--op-accent)" },
  { label: "Orange", value: "var(--op-chart-2)" },
  { label: "Red", value: "var(--op-badge-red)" },
];

const FONT_SIZES = [
  { label: "Small", value: "13px" },
  { label: "Default", value: "14px" },
  { label: "Large", value: "15px" },
];

const DENSITY_OPTIONS: { label: string; value: Density }[] = [
  { label: "Compact", value: "compact" },
  { label: "Default", value: "default" },
  { label: "Comfortable", value: "comfortable" },
];

const THEME_OPTIONS: { label: string; value: Theme; icon: ReactNode }[] = [
  {
    label: "Light",
    value: "light",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="5" />
        <line x1="12" y1="1" x2="12" y2="3" />
        <line x1="12" y1="21" x2="12" y2="23" />
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
        <line x1="1" y1="12" x2="3" y2="12" />
        <line x1="21" y1="12" x2="23" y2="12" />
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
      </svg>
    ) },
  {
    label: "Dark",
    value: "night-shift",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    ) },
];

export default function AppearanceSettings() {
  const { t } = useTranslation();
  const { theme, density, accent, fontSize, setTheme, setDensity, setAccent, setFontSize } = useTheme();
  const { mode: complexityMode, setMode: setComplexityMode } = useUIComplexity();

  // Quick theme toggle handler — also persists to user profile (R10)
  const handleThemeChange = (newTheme: Theme) => {
    setTheme(newTheme);
    api.patch("/api/auth/users/me/preferences", { theme: newTheme }).catch(() => {});
  };

  const handleAccentChange = (color: string) => {
    setAccent(color); // applies CSS vars + saves to localStorage immediately
  };

  const handleFontSizeChange = (size: string) => {
    setFontSize(size); // applies CSS var + saves to localStorage immediately
  };

  const COMPLEXITY_OPTIONS: { label: string; value: UIComplexityMode; description: string }[] = [
    { label: t("settings.appearance.standard", "Standard"), value: "standard", description: t("settings.appearance.standardDesc", "Shows primary actions only. Best for everyday use.") },
    { label: t("settings.appearance.advanced", "Advanced"), value: "advanced", description: t("settings.appearance.advancedDesc", "Shows all configuration panels, developer tools, and advanced filters.") },
  ];

  const save = () => {
    api.patch("/api/auth/users/me/preferences", { theme, accentColor: accent, fontSize, density }).catch(() => {});
    toast.success(t("settings.appearance.saved", "Appearance saved"));
  };

  return (
    <div style={{ display: "grid", gap: "1.25rem", maxWidth: "36rem" }}>
      {/* UI Complexity Mode (R10) */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("settings.appearance.interfaceMode", "Interface Mode")}</h3>
        </div>
        <div className="op-section-card__body" style={{ display: "flex", gap: "0.75rem" }}>
          {COMPLEXITY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setComplexityMode(opt.value)}
              style={{
                flex: 1,
                padding: "0.875rem",
                borderRadius: "0.5rem",
                cursor: "pointer",
                border: complexityMode === opt.value ? "2px solid var(--op-brand)" : "2px solid var(--op-border)",
                background: "transparent",
                fontWeight: complexityMode === opt.value ? 600 : 400,
                fontSize: "0.875rem",
                color: "var(--op-text)",
                textAlign: "left" }}
            >
              <div style={{ fontWeight: 600, marginBottom: "0.25rem" }}>{opt.label}</div>
              <div style={{ fontSize: "0.75rem", color: "var(--op-muted, var(--op-muted))", fontWeight: 400 }}>{opt.description}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Theme */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("settings.appearance.theme", "Theme")}</h3>
        </div>
        <div className="op-section-card__body" style={{ display: "flex", gap: "0.75rem" }}>
          {THEME_OPTIONS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => handleThemeChange(t.value)}
              style={{
                flex: 1,
                padding: "0.875rem",
                borderRadius: "0.5rem",
                cursor: "pointer",
                border:
                  theme === t.value
                    ? "2px solid var(--op-brand)"
                    : "2px solid var(--op-border)",
                background:
                  t.value === "night-shift" ? "var(--op-brand-dk)" : "var(--op-gray-50)",
                color: t.value === "night-shift" ? "var(--op-gray-200)" : "var(--op-brand)",
                fontWeight: theme === t.value ? 600 : 400,
                fontSize: "0.875rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "0.5rem" }}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Accent Color */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("settings.appearance.accentColor", "Accent Color")}</h3>
        </div>
        <div
          className="op-section-card__body"
          style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem" }}
        >
          {ACCENT_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              title={c.label}
              onClick={() => handleAccentChange(c.value)}
              style={{
                width: "2rem",
                height: "2rem",
                borderRadius: "50%",
                background: c.value,
                border:
                  accent === c.value
                    ? "3px solid var(--op-text)"
                    : "3px solid transparent",
                cursor: "pointer",
                outline: "none" }}
            />
          ))}
        </div>
      </div>

      {/* Font Size */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("settings.appearance.fontSize", "Font Size")}</h3>
        </div>
        <div className="op-section-card__body" style={{ display: "flex", gap: "0.75rem" }}>
          {FONT_SIZES.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => handleFontSizeChange(f.value)}
              style={{
                flex: 1,
                padding: "0.625rem",
                borderRadius: "0.375rem",
                cursor: "pointer",
                border:
                  fontSize === f.value
                    ? "2px solid var(--op-brand)"
                    : "2px solid var(--op-border)",
                background: "transparent",
                fontWeight: fontSize === f.value ? 600 : 400,
                fontSize: f.value,
                color: "var(--op-text)" }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Density */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("settings.appearance.density", "Density")}</h3>
        </div>
        <div className="op-section-card__body" style={{ display: "flex", gap: "0.75rem" }}>
          {DENSITY_OPTIONS.map((d) => (
            <button
              key={d.value}
              type="button"
              onClick={() => setDensity(d.value)}
              style={{
                flex: 1,
                padding: "0.625rem",
                borderRadius: "0.375rem",
                cursor: "pointer",
                border:
                  density === d.value
                    ? "2px solid var(--op-brand)"
                    : "2px solid var(--op-border)",
                background: "transparent",
                fontWeight: density === d.value ? 600 : 400,
                fontSize: "0.8125rem",
                color: "var(--op-text)" }}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <button style={{ height: "2rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.8125rem", padding: "0 1rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }} onClick={save}>
          {t("settings.appearance.saveAppearance", "Save Appearance")}
        </button>
      </div>
    </div>
  );
}

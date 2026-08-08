import React, { createContext, useContext, useState } from "react";

export type Theme = "light" | "night-shift";
export type Density = "compact" | "default" | "comfortable";

interface ThemeContextValue {
  theme: Theme;
  density: Density;
  accent: string;
  fontSize: string;
  setTheme: (t: Theme) => void;
  setDensity: (d: Density) => void;
  setAccent: (color: string) => void;
  setFontSize: (size: string) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

// ── localStorage helpers with SecurityError fallback ─────────────────────────

const COOKIE_DOMAIN = ".opseron.com";
const COOKIE_PATH = "/";
const COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

function readStorage(key: string): string | null {
  // Try localStorage first (same-origin)
  try {
    const val = localStorage.getItem(key);
    if (val) return val;
  } catch { /* ignore */ }
  // Fallback to cookie (cross-subdomain)
  try {
    const match = document.cookie.match(new RegExp(`(?:^|; )${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
  } catch { return null; }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch { /* ignore */ }
  // Write cookie for cross-subdomain persistence
  try {
    const encoded = encodeURIComponent(value);
    document.cookie = `${key}=${encoded}; domain=${COOKIE_DOMAIN}; path=${COOKIE_PATH}; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
  } catch { /* ignore */ }
}

// ── DOM attribute helpers ─────────────────────────────────────────────────────

function applyThemeAttr(theme: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", theme);
}

function applyDensityAttr(density: Density): void {
  if (typeof document === "undefined") return;
  if (density !== "default") {
    document.documentElement.setAttribute("data-density", density);
  } else {
    document.documentElement.removeAttribute("data-density");
  }
}

function applyAccent(color: string): void {
  if (typeof document === "undefined") return;
  const el = document.documentElement;

  // Parse the hex color to get RGB components for rgba() usage
  const hex = color.replace("#", "");
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  const rgb = `${r},${g},${b}`;

  // Compute a lighter tint (~80% lightness) for gradients and hover backgrounds
  // Simple approach: blend toward white at 70%
  const lt = (c: number) => Math.round(c + (255 - c) * 0.7);
  const brandEnd = `rgb(${lt(r)},${lt(g)},${lt(b)})`;

  // Compute a very light background tint (~95% lightness) for brand-lt
  const vlt = (c: number) => Math.round(c + (255 - c) * 0.92);
  const brandLt = `rgb(${vlt(r)},${vlt(g)},${vlt(b)})`;

  // Set the root token — everything else cascades from --c-brand
  el.style.setProperty("--c-brand", color);
  el.style.setProperty("--c-brand-dk", color);
  // components.css defines its own local --brand / --brand-dk on :root
  el.style.setProperty("--brand", color);
  el.style.setProperty("--brand-dk", color);
  // sf-brand is var(--op-accent) in CSS but inline style overrides cascade,
  // so set it explicitly too so legacy references pick it up
  el.style.setProperty("--sf-brand", color);
  el.style.setProperty("--sf-brand-dark", color);
  el.style.setProperty("--sf-sidebar-active", color);
  // Gradient end color and shadow RGB — used in op-btn--primary, stat-card, etc.
  el.style.setProperty("--brand-end", brandEnd);
  el.style.setProperty("--brand-shadow-rgb", rgb);
  // Light tint for hover backgrounds, op-empty-state icons, etc.
  el.style.setProperty("--brand-lt", brandLt);
  el.style.setProperty("--c-brand-lt", brandLt);
}

function applyFontSize(size: string): void {
  if (typeof document === "undefined") return;
  // global.css uses --text-base for body font size
  document.documentElement.style.setProperty("--text-base", size);
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = readStorage("Opseron-theme");
    const resolved: Theme =
      stored === "night-shift" || stored === "dark" ? "night-shift" : "light";
    applyThemeAttr(resolved);
    return resolved;
  });

  const [density, setDensityState] = useState<Density>(() => {
    const stored = readStorage("Opseron-density");
    const resolved: Density =
      stored === "compact" || stored === "comfortable" ? (stored as Density) : "default";
    applyDensityAttr(resolved);
    return resolved;
  });

  const [accent, setAccentState] = useState<string>(() => {
    const stored = readStorage("Opseron-accent") ?? "var(--op-info)";
    applyAccent(stored);
    return stored;
  });

  const [fontSize, setFontSizeState] = useState<string>(() => {
    const stored = readStorage("Opseron-font-size") ?? "14px";
    applyFontSize(stored);
    return stored;
  });

  const setTheme = (t: Theme) => {
    applyThemeAttr(t);
    writeStorage("Opseron-theme", t);
    setThemeState(t);
  };

  const setDensity = (d: Density) => {
    applyDensityAttr(d);
    writeStorage("Opseron-density", d);
    setDensityState(d);
  };

  const setAccent = (color: string) => {
    applyAccent(color);
    writeStorage("Opseron-accent", color);
    setAccentState(color);
  };

  const setFontSize = (size: string) => {
    applyFontSize(size);
    writeStorage("Opseron-font-size", size);
    setFontSizeState(size);
  };

  const toggleTheme = () =>
    setTheme(theme === "light" ? "night-shift" : "light");

  return (
    <ThemeContext.Provider value={{ theme, density, accent, fontSize, setTheme, setDensity, setAccent, setFontSize, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}

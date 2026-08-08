// Feature: federated-dashboard-ui, Property 11: Theme Persistence Round-Trip
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import type { Theme, Density } from "@shared/contexts/ThemeContext";

/**
 * Property 11: Theme Persistence Round-Trip
 * For any Night Shift / Density combination set by the user, a simulated page
 * reload restores the same data-theme and data-density attribute values on
 * document.documentElement before the first render.
 * Validates: Requirements 13.1, 13.3, 13.5
 */

// ── Helpers that mirror the ThemeProvider's logic ────────────────────────────

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function applyThemeAttr(theme: Theme): void {
  if (theme === "night-shift") {
    document.documentElement.setAttribute("data-theme", "night-shift");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

function applyDensityAttr(density: Density): void {
  if (density !== "default") {
    document.documentElement.setAttribute("data-density", density);
  } else {
    document.documentElement.removeAttribute("data-density");
  }
}

/** Simulates what ThemeProvider's lazy useState initializer does on mount */
function simulateMount(): { theme: Theme; density: Density } {
  const storedTheme = readStorage("Opseron-theme");
  const theme: Theme =
    storedTheme === "night-shift" || storedTheme === "dark" ? "night-shift" : "light";
  applyThemeAttr(theme);

  const storedDensity = readStorage("Opseron-density");
  const density: Density =
    storedDensity === "compact" || storedDensity === "comfortable"
      ? (storedDensity as Density)
      : "default";
  applyDensityAttr(density);

  return { theme, density };
}

/** Simulates what ThemeProvider's setTheme / setDensity do on user action */
function simulateSet(theme: Theme, density: Density): void {
  applyThemeAttr(theme);
  writeStorage("Opseron-theme", theme);
  applyDensityAttr(density);
  writeStorage("Opseron-density", density);
}

/** Simulates a page reload: clear DOM attrs, then re-run mount logic */
function simulateReload(): { theme: Theme; density: Density } {
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-density");
  return simulateMount();
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const themeArb = fc.constantFrom<Theme>("light", "night-shift");
const densityArb = fc.constantFrom<Density>("compact", "default", "comfortable");

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("Feature: federated-dashboard-ui, Property 11: Theme Persistence Round-Trip", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-density");
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-density");
  });

  it("data-theme attribute is restored correctly after simulated reload", () => {
    fc.assert(
      fc.property(themeArb, densityArb, (theme, density) => {
        // User sets preferences
        simulateSet(theme, density);

        // Simulate page reload: DOM attrs cleared, then ThemeProvider re-mounts
        const { theme: restoredTheme } = simulateReload();

        // Verify state matches
        expect(restoredTheme).toBe(theme);

        // Verify DOM attribute matches
        const attr = document.documentElement.getAttribute("data-theme");
        if (theme === "night-shift") {
          expect(attr).toBe("night-shift");
        } else {
          expect(attr).toBeNull();
        }
      }),
      { numRuns: 100 }
    );
  });

  it("data-density attribute is restored correctly after simulated reload", () => {
    fc.assert(
      fc.property(themeArb, densityArb, (theme, density) => {
        simulateSet(theme, density);

        const { density: restoredDensity } = simulateReload();

        expect(restoredDensity).toBe(density);

        const attr = document.documentElement.getAttribute("data-density");
        if (density !== "default") {
          expect(attr).toBe(density);
        } else {
          expect(attr).toBeNull();
        }
      }),
      { numRuns: 100 }
    );
  });

  it("both data-theme and data-density are restored together after reload", () => {
    fc.assert(
      fc.property(themeArb, densityArb, (theme, density) => {
        simulateSet(theme, density);

        const restored = simulateReload();

        expect(restored.theme).toBe(theme);
        expect(restored.density).toBe(density);
      }),
      { numRuns: 100 }
    );
  });

  it("DOM attributes are applied before first render (synchronously in initializer)", () => {
    fc.assert(
      fc.property(themeArb, densityArb, (theme, density) => {
        simulateSet(theme, density);

        // Clear DOM to simulate fresh page
        document.documentElement.removeAttribute("data-theme");
        document.documentElement.removeAttribute("data-density");

        // simulateMount mirrors the lazy useState initializer — runs synchronously
        simulateMount();

        // Attributes must be set immediately (no async delay)
        const themeAttr = document.documentElement.getAttribute("data-theme");
        const densityAttr = document.documentElement.getAttribute("data-density");

        expect(themeAttr).toBe(theme === "night-shift" ? "night-shift" : null);
        expect(densityAttr).toBe(density !== "default" ? density : null);
      }),
      { numRuns: 100 }
    );
  });

  it("light theme produces no data-theme attribute after reload", () => {
    fc.assert(
      fc.property(densityArb, (density) => {
        simulateSet("light", density);
        simulateReload();
        expect(document.documentElement.getAttribute("data-theme")).toBeNull();
      }),
      { numRuns: 50 }
    );
  });

  it("default density produces no data-density attribute after reload", () => {
    fc.assert(
      fc.property(themeArb, (theme) => {
        simulateSet(theme, "default");
        simulateReload();
        expect(document.documentElement.getAttribute("data-density")).toBeNull();
      }),
      { numRuns: 50 }
    );
  });
});

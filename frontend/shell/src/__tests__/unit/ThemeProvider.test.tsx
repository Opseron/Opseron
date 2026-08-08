// Unit tests for ThemeProvider — Requirements 13.1, 13.3, 13.5
import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, act } from "@testing-library/react";
import { ThemeProvider, useTheme } from "@shared/contexts/ThemeContext";

// ── Helper component to read context values ───────────────────────────────────

function ThemeConsumer({
  onRender }: {
  onRender: (ctx: ReturnType<typeof useTheme>) => void;
}) {
  const ctx = useTheme();
  onRender(ctx);
  return null;
}

function renderProvider(onRender: (ctx: ReturnType<typeof useTheme>) => void) {
  return render(
    <ThemeProvider>
      <ThemeConsumer onRender={onRender} />
    </ThemeProvider>
  );
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-density");
});

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-density");
  vi.restoreAllMocks();
});

// ── Theme restoration from localStorage ──────────────────────────────────────

describe("ThemeProvider — restores theme from localStorage on mount", () => {
  it("restores night-shift theme from localStorage", () => {
    localStorage.setItem("Opseron-theme", "night-shift");

    let capturedTheme = "";
    renderProvider((ctx) => { capturedTheme = ctx.theme; });

    expect(capturedTheme).toBe("night-shift");
    expect(document.documentElement.getAttribute("data-theme")).toBe("night-shift");
  });

  it("defaults to light when localStorage has no theme entry", () => {
    let capturedTheme = "";
    renderProvider((ctx) => { capturedTheme = ctx.theme; });

    expect(capturedTheme).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("defaults to light when localStorage has an unrecognised value", () => {
    localStorage.setItem("Opseron-theme", "solarized");

    let capturedTheme = "";
    renderProvider((ctx) => { capturedTheme = ctx.theme; });

    expect(capturedTheme).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("treats legacy 'dark' value as night-shift", () => {
    localStorage.setItem("Opseron-theme", "dark");

    let capturedTheme = "";
    renderProvider((ctx) => { capturedTheme = ctx.theme; });

    expect(capturedTheme).toBe("night-shift");
    expect(document.documentElement.getAttribute("data-theme")).toBe("night-shift");
  });
});

// ── Density restoration from localStorage ────────────────────────────────────

describe("ThemeProvider — restores density from localStorage on mount", () => {
  it("restores compact density from localStorage", () => {
    localStorage.setItem("Opseron-density", "compact");

    let capturedDensity = "";
    renderProvider((ctx) => { capturedDensity = ctx.density; });

    expect(capturedDensity).toBe("compact");
    expect(document.documentElement.getAttribute("data-density")).toBe("compact");
  });

  it("restores comfortable density from localStorage", () => {
    localStorage.setItem("Opseron-density", "comfortable");

    let capturedDensity = "";
    renderProvider((ctx) => { capturedDensity = ctx.density; });

    expect(capturedDensity).toBe("comfortable");
    expect(document.documentElement.getAttribute("data-density")).toBe("comfortable");
  });

  it("defaults to default density when localStorage has no entry", () => {
    let capturedDensity = "";
    renderProvider((ctx) => { capturedDensity = ctx.density; });

    expect(capturedDensity).toBe("default");
    expect(document.documentElement.getAttribute("data-density")).toBeNull();
  });

  it("defaults to default density for unrecognised value", () => {
    localStorage.setItem("Opseron-density", "ultra-compact");

    let capturedDensity = "";
    renderProvider((ctx) => { capturedDensity = ctx.density; });

    expect(capturedDensity).toBe("default");
    expect(document.documentElement.getAttribute("data-density")).toBeNull();
  });
});

// ── DOM attributes set before first render ────────────────────────────────────

describe("ThemeProvider — data-theme and data-density set before first render", () => {
  it("data-theme is set synchronously during the first render cycle", () => {
    localStorage.setItem("Opseron-theme", "night-shift");

    // Capture the attribute value inside the render callback (first render)
    let attrDuringRender: string | null = "NOT_SET";
    render(
      <ThemeProvider>
        <ThemeConsumer
          onRender={() => {
            attrDuringRender = document.documentElement.getAttribute("data-theme");
          }}
        />
      </ThemeProvider>
    );

    expect(attrDuringRender).toBe("night-shift");
  });

  it("data-density is set synchronously during the first render cycle", () => {
    localStorage.setItem("Opseron-density", "compact");

    let attrDuringRender: string | null = "NOT_SET";
    render(
      <ThemeProvider>
        <ThemeConsumer
          onRender={() => {
            attrDuringRender = document.documentElement.getAttribute("data-density");
          }}
        />
      </ThemeProvider>
    );

    expect(attrDuringRender).toBe("compact");
  });

  it("sets data-theme='light' when theme is light (first render)", () => {
    localStorage.setItem("Opseron-theme", "light");

    let attrDuringRender: string | null = "NOT_CHECKED";
    render(
      <ThemeProvider>
        <ThemeConsumer
          onRender={() => {
            attrDuringRender = document.documentElement.getAttribute("data-theme");
          }}
        />
      </ThemeProvider>
    );

    expect(attrDuringRender).toBe("light");
  });
});

// ── SecurityError fallback (private browsing) ─────────────────────────────────

describe("ThemeProvider — SecurityError from localStorage falls back to in-memory state", () => {
  it("falls back to light theme when localStorage.getItem throws SecurityError", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Access denied", "SecurityError");
    });

    let capturedTheme = "";
    // Should not throw
    expect(() => {
      renderProvider((ctx) => { capturedTheme = ctx.theme; });
    }).not.toThrow();

    expect(capturedTheme).toBe("light");
  });

  it("falls back to default density when localStorage.getItem throws SecurityError", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Access denied", "SecurityError");
    });

    let capturedDensity = "";
    renderProvider((ctx) => { capturedDensity = ctx.density; });

    expect(capturedDensity).toBe("default");
  });

  it("setTheme still updates state when localStorage.setItem throws SecurityError", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Access denied", "SecurityError");
    });

    let capturedCtx!: ReturnType<typeof useTheme>;
    renderProvider((ctx) => { capturedCtx = ctx; });

    // Should not throw even when localStorage is unavailable
    expect(() => {
      act(() => capturedCtx.setTheme("night-shift"));
    }).not.toThrow();

    expect(capturedCtx.theme).toBe("night-shift");
    expect(document.documentElement.getAttribute("data-theme")).toBe("night-shift");
  });

  it("setDensity still updates state when localStorage.setItem throws SecurityError", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Access denied", "SecurityError");
    });

    let capturedCtx!: ReturnType<typeof useTheme>;
    renderProvider((ctx) => { capturedCtx = ctx; });

    expect(() => {
      act(() => capturedCtx.setDensity("compact"));
    }).not.toThrow();

    expect(capturedCtx.density).toBe("compact");
    expect(document.documentElement.getAttribute("data-density")).toBe("compact");
  });
});

// ── setTheme / setDensity / toggleTheme behaviour ────────────────────────────

describe("ThemeProvider — setTheme and setDensity update DOM and localStorage", () => {
  it("setTheme('night-shift') sets data-theme attribute and persists to localStorage", () => {
    let capturedCtx!: ReturnType<typeof useTheme>;
    renderProvider((ctx) => { capturedCtx = ctx; });

    act(() => capturedCtx.setTheme("night-shift"));

    expect(document.documentElement.getAttribute("data-theme")).toBe("night-shift");
    expect(localStorage.getItem("Opseron-theme")).toBe("night-shift");
  });

  it("setTheme('light') sets data-theme='light' and persists to localStorage", () => {
    localStorage.setItem("Opseron-theme", "night-shift");

    let capturedCtx!: ReturnType<typeof useTheme>;
    renderProvider((ctx) => { capturedCtx = ctx; });

    act(() => capturedCtx.setTheme("light"));

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("Opseron-theme")).toBe("light");
  });

  it("toggleTheme switches from light to night-shift", () => {
    let capturedCtx!: ReturnType<typeof useTheme>;
    renderProvider((ctx) => { capturedCtx = ctx; });

    expect(capturedCtx.theme).toBe("light");
    act(() => capturedCtx.toggleTheme());
    expect(capturedCtx.theme).toBe("night-shift");
  });

  it("toggleTheme switches from night-shift to light", () => {
    localStorage.setItem("Opseron-theme", "night-shift");

    let capturedCtx!: ReturnType<typeof useTheme>;
    renderProvider((ctx) => { capturedCtx = ctx; });

    act(() => capturedCtx.toggleTheme());
    expect(capturedCtx.theme).toBe("light");
  });

  it("setDensity('compact') sets data-density attribute and persists to localStorage", () => {
    let capturedCtx!: ReturnType<typeof useTheme>;
    renderProvider((ctx) => { capturedCtx = ctx; });

    act(() => capturedCtx.setDensity("compact"));

    expect(document.documentElement.getAttribute("data-density")).toBe("compact");
    expect(localStorage.getItem("Opseron-density")).toBe("compact");
  });

  it("setDensity('default') removes data-density attribute", () => {
    localStorage.setItem("Opseron-density", "compact");

    let capturedCtx!: ReturnType<typeof useTheme>;
    renderProvider((ctx) => { capturedCtx = ctx; });

    act(() => capturedCtx.setDensity("default"));

    expect(document.documentElement.getAttribute("data-density")).toBeNull();
    expect(localStorage.getItem("Opseron-density")).toBe("default");
  });
});

// ── useTheme outside provider ─────────────────────────────────────────────────

describe("useTheme — throws when used outside ThemeProvider", () => {
  it("throws descriptive error when used outside ThemeProvider", () => {
    function BadConsumer() {
      useTheme();
      return null;
    }

    // Suppress React's error boundary console output
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<BadConsumer />)).toThrow(
      "useTheme must be used within ThemeProvider"
    );
    consoleSpy.mockRestore();
  });
});

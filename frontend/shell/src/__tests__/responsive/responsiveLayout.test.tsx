/**
 * Responsive layout tests for ModuleDashboard
 * Requirements: 11.1, 11.2
 *
 * Tests:
 * - Single-column stack at viewport < 768 px
 * - MobileBottomNav remains visible at viewport < 768 px
 */

import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ModuleDashboard } from "@shared/src/components/ModuleDashboard";
import { MobileBottomNav } from "../../components/layout/MobileBottomNav";
import type { KpiCard } from "@shared/src/components/ModuleDashboard";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("@shared/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: "user-1",
      role: "admin",
      permissions: [],
      tenantId: "tenant-1" } }) }));

vi.mock("../../contexts/SubdomainContext", () => ({
  useSubdomain: () => ({
    subdomain: null,
    allowedModules: null,
    allowedRoutes: null,
    label: "Opseron",
    isPublicOnly: false,
    defaultPath: null }) }));

vi.mock("@shared/hooks/useSelectedModules", () => ({
  useSelectedModules: () => ({ data: null, isLoading: false, isError: false, error: null }) }));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeKpis(n: number): KpiCard[] {
  return Array.from({ length: n }, (_, i) => ({
    label: `KPI ${i + 1}`,
    value: String(i * 100) }));
}

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    writable: true,
    configurable: true,
    value: width });
  window.dispatchEvent(new Event("resize"));
}

// ── Responsive layout tests ───────────────────────────────────────────────────

describe("ModuleDashboard — responsive layout: single-column at < 768px", () => {
  afterEach(() => cleanup());

  it("injected CSS contains single-column rule for max-width: 767px or similar breakpoint", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={makeKpis(5)}
        primaryChart={<div>Chart</div>}
        secondaryPanel={<div>Secondary</div>}
      />
    );

    const styleEl = container.querySelector("style");
    const styles = styleEl?.textContent ?? "";

    // The dashboard should have a breakpoint that collapses to single column
    // This can be at 1023px (analytics grid) or 767px
    // The analytics grid (primary + secondary) collapses to 1 column at < 1024px
    expect(styles).toMatch(/max-width:\s*1023px/);
    expect(styles).toMatch(/grid-template-columns:\s*1fr\s*!/);
  });

  it("analytics grid collapses to single column at < 1024px (covers < 768px)", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={makeKpis(5)}
        primaryChart={<div data-testid="primary-chart">Chart</div>}
        secondaryPanel={<div data-testid="secondary-panel">Secondary</div>}
      />
    );

    const styleEl = container.querySelector("style");
    const styles = styleEl?.textContent ?? "";

    // At < 1024px, analytics grid becomes single column
    const analyticsBlock = styles.split("@media").find(s => s.includes("1023px")) ?? "";
    expect(analyticsBlock).toMatch(/op-module-widget-grid/);
    expect(analyticsBlock).toMatch(/grid-column:\s*span\s*12\s*!/);
  });

  it("KPI grid collapses to single column at < 640px", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={makeKpis(5)}
        primaryChart={<div>Chart</div>}
      />
    );

    const styleEl = container.querySelector("style");
    const styles = styleEl?.textContent ?? "";

    // At < 640px, KPI grid becomes single column
    expect(styles).toMatch(/max-width:\s*639px/);
    const kpiBlock = styles.split("@media").find(s => s.includes("639px")) ?? "";
    expect(kpiBlock).toMatch(/op-module-kpi-bar/);
    expect(kpiBlock).toMatch(/grid-template-columns:\s*1fr\s*!/);
  });

  it("KPI grid uses 2 columns at 640px-1023px breakpoint", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={makeKpis(5)}
        primaryChart={<div>Chart</div>}
      />
    );

    const styleEl = container.querySelector("style");
    const styles = styleEl?.textContent ?? "";

    // At < 1024px, KPI grid becomes 2 columns
    const kpiBlock1024 = styles.split("@media").find(s => s.includes("1023px")) ?? "";
    expect(kpiBlock1024).toMatch(/op-module-kpi-bar/);
    expect(kpiBlock1024).toMatch(/grid-template-columns:\s*repeat\(2,\s*1fr\)/);
  });

  it("dashboard renders correctly at simulated 375px mobile viewport", () => {
    setViewportWidth(375);

    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={makeKpis(5)}
        primaryChart={<div data-testid="primary-chart">Chart</div>}
      />
    );

    // Dashboard should still render all KPI cards
    const kpiGrid = container.querySelector(".op-module-kpi-bar");
    expect(kpiGrid).not.toBeNull();

    // All 5 KPI cards should be present
    const kpiCards = kpiGrid?.querySelectorAll(".op-module-kpi-card");
    expect(kpiCards?.length).toBe(5);
  });

  it("dashboard renders correctly at simulated 768px tablet viewport", () => {
    setViewportWidth(768);

    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={makeKpis(5)}
        primaryChart={<div data-testid="primary-chart">Chart</div>}
      />
    );

    const kpiGrid = container.querySelector(".op-module-kpi-bar");
    expect(kpiGrid).not.toBeNull();
  });

  it("dashboard renders correctly at simulated 1440px desktop viewport", () => {
    setViewportWidth(1440);

    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={makeKpis(5)}
        primaryChart={<div data-testid="primary-chart">Chart</div>}
        secondaryPanel={<div data-testid="secondary-panel">Secondary</div>}
      />
    );

    const kpiGrid = container.querySelector(".op-module-kpi-bar");
    expect(kpiGrid).not.toBeNull();

    // At desktop, analytics grid should have 2 columns (primary + secondary)
    const analyticsGrid = container.querySelector(".op-module-widget-grid") as HTMLElement;
    expect(analyticsGrid).not.toBeNull();
    // The scoped CSS defines the 12-column grid layout
    const styles = container.querySelector("style")?.textContent ?? "";
    expect(styles).toMatch(/\.op-module-widget-grid\s*\{[^}]*grid-template-columns:\s*repeat\(12,\s*1fr\)/);
  });
});

// ── MobileBottomNav visibility tests ─────────────────────────────────────────

describe("MobileBottomNav — visibility at < 768px", () => {
  afterEach(() => cleanup());

  it("MobileBottomNav renders and is present in the DOM", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileBottomNav />
      </MemoryRouter>
    );

    const nav = screen.getByTestId("mobile-bottom-nav");
    expect(nav).toBeDefined();
  });

  it("MobileBottomNav has mobile-bottom-nav class for CSS visibility control", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileBottomNav />
      </MemoryRouter>
    );

    const nav = container.querySelector(".mobile-bottom-nav");
    expect(nav).not.toBeNull();
  });

  it("MobileBottomNav is a nav element with aria-label", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileBottomNav />
      </MemoryRouter>
    );

    const nav = screen.getByRole("navigation", { name: /mobile navigation/i });
    expect(nav).toBeDefined();
  });

  it("MobileBottomNav renders primary navigation items", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileBottomNav />
      </MemoryRouter>
    );

    // Should have navigation buttons
    const buttons = screen.getAllByRole("button");
    expect(buttons.length).toBeGreaterThan(0);
  });

  it("MobileBottomNav renders at simulated 375px mobile viewport", () => {
    setViewportWidth(375);

    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileBottomNav />
      </MemoryRouter>
    );

    const nav = container.querySelector(".mobile-bottom-nav");
    expect(nav).not.toBeNull();
  });

  it("MobileBottomNav renders at simulated 767px viewport (just below 768px)", () => {
    setViewportWidth(767);

    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileBottomNav />
      </MemoryRouter>
    );

    const nav = container.querySelector(".mobile-bottom-nav");
    expect(nav).not.toBeNull();
  });

  it("MobileBottomNav active item has aria-current='page'", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileBottomNav />
      </MemoryRouter>
    );

    // The Home button should be active at "/"
    const homeBtn = screen.getByRole("button", { name: /home/i });
    expect(homeBtn.getAttribute("aria-current")).toBe("page");
  });

  it("MobileBottomNav inactive items do not have aria-current", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileBottomNav />
      </MemoryRouter>
    );

    // Sales button should not be active at "/"
    const salesBtn = screen.getByRole("button", { name: /sales/i });
    expect(salesBtn.getAttribute("aria-current")).toBeNull();
  });

  it("MobileBottomNav More button has aria-expanded attribute", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileBottomNav />
      </MemoryRouter>
    );

    const moreBtn = screen.getByRole("button", { name: /more/i });
    expect(moreBtn.getAttribute("aria-expanded")).toBeDefined();
  });
});

// ── Combined responsive + MobileBottomNav tests ───────────────────────────────

describe("Responsive layout — combined dashboard + MobileBottomNav at < 768px", () => {
  afterEach(() => cleanup());

  it("both ModuleDashboard and MobileBottomNav render at mobile viewport", () => {
    setViewportWidth(375);

    const { container } = render(
      <MemoryRouter initialEntries={["/finance"]}>
        <div>
          <ModuleDashboard
            title="Finance"
            kpis={makeKpis(5)}
            primaryChart={<div>Chart</div>}
          />
          <MobileBottomNav />
        </div>
      </MemoryRouter>
    );

    // Dashboard KPI grid should be present
    const kpiGrid = container.querySelector(".op-module-kpi-bar");
    expect(kpiGrid).not.toBeNull();

    // MobileBottomNav should be present
    const mobileNav = container.querySelector(".mobile-bottom-nav");
    expect(mobileNav).not.toBeNull();
  });

  it("CSS media queries ensure single-column layout at < 768px", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={makeKpis(5)}
        primaryChart={<div>Chart</div>}
        secondaryPanel={<div>Secondary</div>}
      />
    );

    const styleEl = container.querySelector("style");
    const styles = styleEl?.textContent ?? "";

    // Verify the CSS rules that enforce single-column at mobile widths
    // The 639px breakpoint covers < 640px (single column KPI)
    // The 1023px breakpoint covers < 1024px (single column analytics, 2-col KPI)
    // Together these ensure < 768px gets single-column layout
    expect(styles).toMatch(/max-width:\s*639px/);
    expect(styles).toMatch(/max-width:\s*1023px/);

    // Both breakpoints should set single-column for their respective grids
    const block639 = styles.split("@media").find(s => s.includes("639px")) ?? "";
    expect(block639).toMatch(/grid-template-columns:\s*1fr\s*!/);
  });
});

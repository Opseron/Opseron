/**
 * Accessibility tests for WidgetContainer and widget card chrome
 * Requirements: 11.3, 11.4, 11.5
 *
 * Tests:
 * - Widget card interactive controls have accessible names (aria-label or visible text)
 * - WidgetContainer is a chrome-free data layer (card owns header buttons)
 * - Loading widgets render an accessible (aria-busy) skeleton
 * - KPI bar container has aria-label="Key performance indicators"
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { WidgetContainer } from "../../components/widgets/WidgetContainer";
import { ModuleDashboard } from "@shared/src/components/ModuleDashboard";
import type { WidgetDefinition, WidgetLayout } from "../../lib/widgetRegistry";
import type { KpiCard } from "@shared/src/components/ModuleDashboard";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (key: string, fallback: string) => fallback ?? key }) }));

vi.mock("@shared/contexts/AuthContext", () => ({
  useAuth: vi.fn() }));

import { useAuth } from "@shared/contexts/AuthContext";
const mockUseAuth = vi.mocked(useAuth);

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeUser(role = "admin", permissions: string[] = []) {
  return {
    id: "user-1",
    email: "test@example.com",
    firstName: "Test",
    lastName: "User",
    role,
    tenantId: "tenant-1",
    tenantName: "Test Tenant",
    permissions };
}

function makeLayout(overrides?: Partial<WidgetLayout>): WidgetLayout {
  return { widgetId: "test-widget", col: 1, row: 1, w: 3, h: 2, ...overrides };
}

function makeWidgetDef(overrides?: Partial<WidgetDefinition>): WidgetDefinition {
  return {
    widgetId: "test-widget",
    module: "finance",
    title: "Test Widget",
    type: "kpi",
    defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
    fetchFn: vi.fn().mockResolvedValue({ value: 42 }),
    RenderComponent: vi.fn(() => <div data-testid="render-component">rendered</div>),
    ...overrides };
}

function renderWidget(
  def: WidgetDefinition,
  options: {
    user?: ReturnType<typeof makeUser> | null;
    isDashboardContext?: boolean;
    layout?: WidgetLayout;
  } = {}
) {
  const { user = makeUser(), isDashboardContext = false, layout = makeLayout({ widgetId: def.widgetId }) } = options;
  mockUseAuth.mockReturnValue({
    user,
    loading: false,
    isAuthenticated: !!user,
    login: vi.fn(),
    logout: vi.fn() });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <WidgetContainer
          layout={layout}
          def={def}
          isDashboardContext={isDashboardContext}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function makeKpis(n: number): KpiCard[] {
  return Array.from({ length: n }, (_, i) => ({
    label: `KPI ${i + 1}`,
    value: String(i * 100) }));
}

function renderDashboardWithWidgets(onViewReport?: () => void) {
  return render(
    <ModuleDashboard
      title="Finance"
      kpis={makeKpis(3)}
      widgets={[{
        id: "w1",
        title: "Test Widget",
        content: <div>Chart content</div>,
        contentHeight: 200,
        onViewReport }]}
    />
  );
}

// ── Widget card chrome accessibility tests ────────────────────────────────────

describe("Widget card chrome — interactive controls have accessible names", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("widget options menu button has aria-label attribute", () => {
    renderDashboardWithWidgets();

    const menuBtn = screen.getByRole("button", { name: /widget options/i });
    expect(menuBtn).toBeDefined();
    expect(menuBtn.getAttribute("aria-label")).toBeTruthy();
  });

  it("menu button aria-label describes the action (not empty)", () => {
    renderDashboardWithWidgets();

    const menuBtn = screen.getByRole("button", { name: /widget options/i });
    const label = menuBtn.getAttribute("aria-label");
    expect(label).not.toBe("");
    expect(label?.length).toBeGreaterThan(0);
  });

  it("all interactive controls in the widget card have non-empty accessible names", () => {
    const { container } = renderDashboardWithWidgets(() => {});

    const controls = container.querySelectorAll(".op-module-widget-card button, .op-module-widget-card select");
    expect(controls.length).toBeGreaterThan(0);

    controls.forEach(ctl => {
      const label = ctl.getAttribute("aria-label");
      const name = label ?? ctl.textContent ?? "";
      expect(name.trim().length, `Control "${ctl.textContent}" is missing an accessible name`).toBeGreaterThan(0);
    });
  });
});

// ── WidgetContainer loading state accessibility ───────────────────────────────

describe("WidgetContainer — chrome-free data layer + loading state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not render header buttons (the card owns its chrome)", async () => {
    const def = makeWidgetDef({
      widgetId: "a11y-stat-card-test",
      type: "stat-card",
      fetchFn: vi.fn().mockResolvedValue({}) });

    const { container } = renderWidget(def);

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });

    expect(container.querySelectorAll("button").length).toBe(0);
  });

  it("renders aria-busy skeleton with accessible loading label while widget is loading", async () => {
    const def = makeWidgetDef({
      widgetId: "a11y-loading-status-test",
      fetchFn: () => new Promise(() => {}) });

    const { container } = renderWidget(def);

    await waitFor(() => {
      const busy = container.querySelector('[aria-busy="true"]');
      expect(busy).not.toBeNull();
      const label = busy?.getAttribute("aria-label") ?? "";
      expect(label.trim().length).toBeGreaterThan(0);
    });
  });

  it("aria-busy indicator is not present after data loads", async () => {
    const def = makeWidgetDef({
      widgetId: "a11y-no-status-after-load",
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    const { container } = renderWidget(def);

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });

    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });
});

// ── KPI bar accessibility ─────────────────────────────────────────────────────

describe("ModuleDashboard KPI bar — accessibility: aria-label", () => {
  it("KPI bar container has aria-label='Key performance indicators'", () => {
    const { container } = render(
      <ModuleDashboard
        title="Finance"
        kpis={makeKpis(5)}
        primaryChart={<div>Chart</div>}
      />
    );

    const kpiBar = container.querySelector('[aria-label="Key performance indicators"]');
    expect(kpiBar).not.toBeNull();
  });

  it("KPI bar aria-label is exactly 'Key performance indicators'", () => {
    const { container } = render(
      <ModuleDashboard
        title="HR"
        kpis={makeKpis(4)}
        primaryChart={<div>Chart</div>}
      />
    );

    const kpiBar = container.querySelector('[aria-label="Key performance indicators"]');
    expect(kpiBar?.getAttribute("aria-label")).toBe("Key performance indicators");
  });

  it("KPI bar is present for any number of KPIs between 3 and 6", () => {
    for (let n = 3; n <= 6; n++) {
      const { container, unmount } = render(
        <ModuleDashboard
          title="Test"
          kpis={makeKpis(n)}
          primaryChart={<div>Chart</div>}
        />
      );

      const kpiBar = container.querySelector('[aria-label="Key performance indicators"]');
      expect(kpiBar, `KPI bar missing for n=${n}`).not.toBeNull();
      unmount();
    }
  });

  it("KPI bar is a container element (div or section)", () => {
    const { container } = render(
      <ModuleDashboard
        title="CRM"
        kpis={makeKpis(5)}
        primaryChart={<div>Chart</div>}
      />
    );

    const kpiBar = container.querySelector('[aria-label="Key performance indicators"]');
    expect(kpiBar).not.toBeNull();
    const tagName = kpiBar?.tagName.toLowerCase();
    expect(["div", "section", "ul", "ol"]).toContain(tagName);
  });
});

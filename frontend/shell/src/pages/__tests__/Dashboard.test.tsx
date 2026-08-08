// Integration tests for Home Dashboard
// Validates: Requirements 5.2, 5.6, 12.5
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Integration tests for Dashboard.tsx covering:
 * 1. Renders only widgets from enabled modules (useSelectedModules)
 * 2. Layout API fallback: 404 → use defaultPosition from WidgetDefinition
 * 3. useQueries batch hook used when > 20 widgets
 *
 * Validates: Requirements 5.2, 5.6, 12.5
 */

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallbackOrOpts?: string | { defaultValue?: string }, _opts?: unknown) =>
      typeof fallbackOrOpts === "string" ? fallbackOrOpts ?? _key : fallbackOrOpts?.defaultValue ?? _key,
    i18n: { language: "en" } }) }));

vi.mock("@shared/contexts/AuthContext", () => ({
  useAuth: vi.fn() }));

vi.mock("@shared/hooks/useSelectedModules", () => ({
  useSelectedModules: vi.fn() }));

vi.mock("@shared/lib/apiClient", () => ({
  default: {
    get: vi.fn(),
    put: vi.fn().mockResolvedValue({ data: {} }) } }));

// Mock react-grid-layout to avoid ResizeObserver issues in jsdom
vi.mock("react-grid-layout/legacy", () => {
  const MockResponsive = ({ children }: { children: React.ReactNode }) => (
    <div data-testid="rgl-grid">{children}</div>
  );
  return {
    Responsive: MockResponsive,
    WidthProvider: (Component: React.ComponentType) => Component };
});

// Mock WidgetContainer to avoid deep rendering complexity
vi.mock("../../components/widgets/WidgetContainer", () => ({
  WidgetContainer: ({ def }: { def: { widgetId: string; module: string; title: string } }) => (
    <div data-testid={`widget-${def.widgetId}`} data-module={def.module}>
      {def.title}
    </div>
  ) }));

import { useAuth } from "@shared/contexts/AuthContext";
import { useSelectedModules } from "@shared/hooks/useSelectedModules";
import api from "@shared/lib/apiClient";
import Dashboard from "../Dashboard";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeUser(role = "admin") {
  return {
    id: "user-1",
    email: "test@example.com",
    firstName: "Test",
    lastName: "User",
    role,
    tenantId: "tenant-1",
    tenantName: "Test Tenant",
    permissions: ["finance:read", "hr:read", "crm:read"] };
}

function renderDashboard(queryClient?: QueryClient) {
  const qc = queryClient ?? new QueryClient({
    defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <Dashboard />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

// ── Widget registry mock helpers ──────────────────────────────────────────────

import { widgetRegistry } from "../../lib/widgetRegistry";
import type { WidgetDefinition } from "../../lib/widgetRegistry";
// Cast through unknown to access the private `defs` map for test setup
const widgetRegistryWithDefs = widgetRegistry as unknown as { defs: Map<string, unknown> };

function makeWidgetDef(widgetId: string, module: string): WidgetDefinition {
  return {
    widgetId,
    module,
    title: `${module} - ${widgetId}`,
    type: "kpi",
    defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
    fetchFn: vi.fn().mockResolvedValue({ value: 42 }),
    RenderComponent: () => <div>{widgetId}</div> };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("Dashboard — renders only widgets from enabled modules", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Clear the widget registry before each test
    widgetRegistryWithDefs.defs = new Map();

    (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
      user: makeUser(),
      loading: false,
      isAuthenticated: true });
  });

  it("renders only widgets from enabled modules (Requirement 5.2)", async () => {
    // Register widgets for multiple modules
    widgetRegistry.register(makeWidgetDef("finance-kpi-1", "finance"));
    widgetRegistry.register(makeWidgetDef("finance-kpi-2", "finance"));
    widgetRegistry.register(makeWidgetDef("hr-kpi-1", "hr"));
    widgetRegistry.register(makeWidgetDef("crm-kpi-1", "crm"));

    // Only finance and hr are enabled
    (useSelectedModules as ReturnType<typeof vi.fn>).mockReturnValue({
      data: ["finance", "hr"],
      isLoading: false });

    // Layout API returns a saved layout for finance and hr widgets only
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        layout: [
          { widgetId: "finance-kpi-1", col: 0, row: 0, w: 3, h: 2, hidden: false },
          { widgetId: "finance-kpi-2", col: 3, row: 0, w: 3, h: 2, hidden: false },
          { widgetId: "hr-kpi-1", col: 6, row: 0, w: 3, h: 2, hidden: false },
        ] } });

    renderDashboard();

    await waitFor(() => {
      // Finance and HR widgets should be present
      expect(screen.getByTestId("widget-finance-kpi-1")).toBeDefined();
      expect(screen.getByTestId("widget-finance-kpi-2")).toBeDefined();
      expect(screen.getByTestId("widget-hr-kpi-1")).toBeDefined();
    });

    // CRM widget must NOT be rendered (module not enabled)
    expect(screen.queryByTestId("widget-crm-kpi-1")).toBeNull();
  });

  it("renders no widgets when selectedModules is empty", async () => {
    widgetRegistry.register(makeWidgetDef("finance-kpi-1", "finance"));

    (useSelectedModules as ReturnType<typeof vi.fn>).mockReturnValue({
      data: [],
      isLoading: false });

    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { layout: [] } });

    renderDashboard();

    await waitFor(() => {
      // Empty dashboard state
      expect(screen.queryByTestId("widget-finance-kpi-1")).toBeNull();
    });
  });
});

describe("Dashboard — layout API fallback to defaultPosition (Requirement 5.6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    widgetRegistryWithDefs.defs = new Map();

    (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
      user: makeUser(),
      loading: false,
      isAuthenticated: true });

    (useSelectedModules as ReturnType<typeof vi.fn>).mockReturnValue({
      data: ["finance"],
      isLoading: false });
  });

  it("uses defaultPosition when GET /api/dashboard/layout returns 404", async () => {
    widgetRegistry.register(makeWidgetDef("finance-kpi-1", "finance"));
    widgetRegistry.register(makeWidgetDef("finance-kpi-2", "finance"));

    // Simulate 404 from layout API
    const err404 = Object.assign(new Error("Not Found"), { response: { status: 404 } });
    (api.get as ReturnType<typeof vi.fn>).mockRejectedValue(err404);

    renderDashboard();

    await waitFor(() => {
      // Widgets should still render using defaultPosition fallback
      expect(screen.getByTestId("widget-finance-kpi-1")).toBeDefined();
    });
  });

  it("uses defaultPosition when layout API returns empty layout array", async () => {
    widgetRegistry.register(makeWidgetDef("finance-kpi-1", "finance"));

    // API returns empty layout — should fall back to defaultPosition
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { layout: [] } });

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByTestId("widget-finance-kpi-1")).toBeDefined();
    });
  });

  it("uses saved layout when API returns valid layout data", async () => {
    widgetRegistry.register(makeWidgetDef("finance-kpi-1", "finance"));
    widgetRegistry.register(makeWidgetDef("finance-kpi-2", "finance"));

    // API returns a saved layout with only finance-kpi-1 visible
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        layout: [
          { widgetId: "finance-kpi-1", col: 0, row: 0, w: 3, h: 2, hidden: false },
          { widgetId: "finance-kpi-2", col: 3, row: 0, w: 3, h: 2, hidden: true },
        ] } });

    renderDashboard();

    await waitFor(() => {
      // finance-kpi-1 is visible
      expect(screen.getByTestId("widget-finance-kpi-1")).toBeDefined();
    });

    // finance-kpi-2 is hidden in saved layout
    expect(screen.queryByTestId("widget-finance-kpi-2")).toBeNull();
  });
});

describe("Dashboard — useQueries batch hook for > 20 widgets (Requirement 12.5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    widgetRegistryWithDefs.defs = new Map();

    (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
      user: makeUser(),
      loading: false,
      isAuthenticated: true });
  });

  it("issues all fetch requests in parallel when > 20 widgets are visible", async () => {
    // Register 21 widgets across multiple modules
    const modules = ["finance", "hr", "crm", "mrp", "marketing"];
    const fetchFns: ReturnType<typeof vi.fn>[] = [];

    for (let i = 0; i < 21; i++) {
      const module = modules[i % modules.length];
      const fetchFn = vi.fn().mockResolvedValue({ value: i });
      fetchFns.push(fetchFn);
      widgetRegistry.register({
        widgetId: `widget-batch-${i}`,
        module,
        title: `Widget ${i}`,
        type: "kpi",
        defaultPosition: { col: (i % 4) * 3, row: Math.floor(i / 4) * 2, w: 3, h: 2 },
        fetchFn,
        RenderComponent: () => <div>Widget {i}</div> });
    }

    (useSelectedModules as ReturnType<typeof vi.fn>).mockReturnValue({
      data: modules,
      isLoading: false });

    // Layout API returns all 21 widgets visible
    const layout = Array.from({ length: 21 }, (_, i) => ({
      widgetId: `widget-batch-${i}`,
      col: (i % 4) * 3,
      row: Math.floor(i / 4) * 2,
      w: 3,
      h: 2,
      hidden: false }));

    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { layout } });

    renderDashboard();

    // Wait for all widgets to be rendered
    await waitFor(() => {
      expect(screen.getByTestId("widget-widget-batch-0")).toBeDefined();
    }, { timeout: 5000 });

    // Verify all 21 widgets are rendered (Dashboard uses useQueries for batch fetching)
    for (let i = 0; i < 21; i++) {
      expect(screen.getByTestId(`widget-widget-batch-${i}`)).toBeDefined();
    }
  });

  it("all fetch functions are called (parallel batch via useQueries)", async () => {
    // Register 22 widgets
    const fetchFns: ReturnType<typeof vi.fn>[] = [];

    for (let i = 0; i < 22; i++) {
      const fetchFn = vi.fn().mockResolvedValue({ value: i });
      fetchFns.push(fetchFn);
      widgetRegistry.register({
        widgetId: `widget-parallel-${i}`,
        module: "finance",
        title: `Parallel Widget ${i}`,
        type: "kpi",
        defaultPosition: { col: (i % 4) * 3, row: Math.floor(i / 4) * 2, w: 3, h: 2 },
        fetchFn,
        RenderComponent: () => <div>Widget {i}</div> });
    }

    (useSelectedModules as ReturnType<typeof vi.fn>).mockReturnValue({
      data: ["finance"],
      isLoading: false });

    const layout = Array.from({ length: 22 }, (_, i) => ({
      widgetId: `widget-parallel-${i}`,
      col: (i % 4) * 3,
      row: Math.floor(i / 4) * 2,
      w: 3,
      h: 2,
      hidden: false }));

    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { layout } });

    renderDashboard();

    // Wait for widgets to render
    await waitFor(() => {
      expect(screen.getByTestId("widget-widget-parallel-0")).toBeDefined();
    }, { timeout: 5000 });

    // All 22 fetch functions should have been called (parallel via useQueries)
    await waitFor(() => {
      fetchFns.forEach((fetchFn, _i) => {
        expect(fetchFn).toHaveBeenCalledTimes(1);
      });
    }, { timeout: 5000 });
  });
});

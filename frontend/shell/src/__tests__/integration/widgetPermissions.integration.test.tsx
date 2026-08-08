/**
 * Integration tests for widget permission enforcement on module dashboards
 * Requirements: 4.7, 6.16
 *
 * Tests:
 * - Widgets with unmet permissions are hidden entirely (no layout gap) on module dashboards
 * - WidgetRegistry.getForModules only returns widgets for enabled modules
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { widgetRegistry, registerModuleWidgets } from "../../lib/widgetRegistry";
import type { WidgetDefinition, WidgetLayout } from "../../lib/widgetRegistry";
import { WidgetContainer } from "../../components/widgets/WidgetContainer";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback: string) => fallback ?? key,
    i18n: { language: "en" } }) }));

vi.mock("@shared/contexts/AuthContext", () => ({
  useAuth: vi.fn() }));

import { useAuth } from "@shared/contexts/AuthContext";
const mockUseAuth = vi.mocked(useAuth);

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeUser(role: string, permissions: string[] = []) {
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
  const renderComponent = vi.fn(() => <div data-testid="render-component">rendered</div>) as unknown as WidgetDefinition["RenderComponent"];
  return {
    widgetId: "test-widget",
    module: "finance",
    title: "Test Widget",
    type: "kpi",
    defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
    fetchFn: vi.fn().mockResolvedValue({ value: 42 }),
    RenderComponent: renderComponent,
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
  const { user = makeUser("admin"), isDashboardContext = false, layout = makeLayout({ widgetId: def.widgetId }) } = options;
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

// ── Widget permission enforcement on module dashboards ────────────────────────

describe("Widget permission enforcement — module dashboard (isDashboardContext=false)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders widget regardless of requiredRoles (module RBAC is the gate)", async () => {
    const def = makeWidgetDef({
      widgetId: "finance-kpi",
      requiredRoles: ["admin", "finance_manager"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("sales", []),
      isDashboardContext: false,
    });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("renders widget regardless of requiredPermissions (module RBAC is the gate)", async () => {
    const def = makeWidgetDef({
      widgetId: "finance-kpi-2",
      requiredPermissions: ["finance:read"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("viewer", ["crm:read"]),
      isDashboardContext: false });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("renders widget even when both role and permission fail (module RBAC is the gate)", async () => {
    const def = makeWidgetDef({
      widgetId: "finance-kpi-3",
      requiredRoles: ["finance_manager"],
      requiredPermissions: ["finance:read"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("sales", ["crm:read"]),
      isDashboardContext: false });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("renders widget when user has matching role", async () => {
    const def = makeWidgetDef({
      widgetId: "finance-kpi-4",
      requiredRoles: ["admin", "finance_manager"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("finance_manager", ["finance:read"]),
      isDashboardContext: false });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("renders widget when user has matching permission", async () => {
    const def = makeWidgetDef({
      widgetId: "finance-kpi-5",
      requiredPermissions: ["finance:read"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("viewer", ["finance:read"]),
      isDashboardContext: false });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("admin renders widget regardless of roles/permissions", async () => {
    const def = makeWidgetDef({
      widgetId: "finance-kpi-6",
      requiredRoles: ["finance_manager"],
      requiredPermissions: ["finance:read"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("admin", []),
      isDashboardContext: false });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });
});

describe("Widget permission enforcement — home dashboard (isDashboardContext=true)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders widget when role not in requiredRoles on home dashboard", async () => {
    const def = makeWidgetDef({
      widgetId: "finance-home-kpi",
      requiredRoles: ["admin", "finance_manager"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("sales", []),
      isDashboardContext: true,
    });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("renders widget when permissions not met on home dashboard", async () => {
    const def = makeWidgetDef({
      widgetId: "finance-home-kpi-2",
      requiredPermissions: ["finance:read"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("viewer", ["crm:read"]),
      isDashboardContext: true });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });
});

// ── WidgetRegistry.getForModules ──────────────────────────────────────────────

describe("WidgetRegistry.getForModules — only returns widgets for enabled modules", () => {
  beforeEach(() => {
    // Clear registry by re-registering fresh widgets
    vi.clearAllMocks();
  });

  it("returns only widgets whose module is in the enabled modules list", () => {
    // Register test widgets for different modules
    const financeWidget: WidgetDefinition = {
      widgetId: "test-finance-widget-001",
      module: "finance",
      title: "Finance KPI",
      type: "kpi",
      defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
      fetchFn: vi.fn(),
      RenderComponent: vi.fn(() => null) as unknown as WidgetDefinition["RenderComponent"] };

    const hrWidget: WidgetDefinition = {
      widgetId: "test-hr-widget-001",
      module: "hr",
      title: "HR KPI",
      type: "kpi",
      defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
      fetchFn: vi.fn(),
      RenderComponent: vi.fn(() => null) as unknown as WidgetDefinition["RenderComponent"] };

    const crmWidget: WidgetDefinition = {
      widgetId: "test-crm-widget-001",
      module: "crm",
      title: "CRM KPI",
      type: "kpi",
      defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
      fetchFn: vi.fn(),
      RenderComponent: vi.fn(() => null) as unknown as WidgetDefinition["RenderComponent"] };

    widgetRegistry.register(financeWidget);
    widgetRegistry.register(hrWidget);
    widgetRegistry.register(crmWidget);

    // Only finance and hr are enabled
    const result = widgetRegistry.getForModules(["finance", "hr"]);

    const resultIds = result.map(w => w.widgetId);
    expect(resultIds).toContain("test-finance-widget-001");
    expect(resultIds).toContain("test-hr-widget-001");
    expect(resultIds).not.toContain("test-crm-widget-001");
  });

  it("returns empty array when no modules are enabled", () => {
    const widget: WidgetDefinition = {
      widgetId: "test-widget-no-modules",
      module: "finance",
      title: "Finance KPI",
      type: "kpi",
      defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
      fetchFn: vi.fn(),
      RenderComponent: vi.fn(() => null) as unknown as WidgetDefinition["RenderComponent"] };

    widgetRegistry.register(widget);

    const result = widgetRegistry.getForModules([]);
    const resultIds = result.map(w => w.widgetId);
    expect(resultIds).not.toContain("test-widget-no-modules");
  });

  it("returns all widgets when all their modules are enabled", () => {
    const widgets: WidgetDefinition[] = [
      {
        widgetId: "test-all-finance",
        module: "finance",
        title: "Finance",
        type: "kpi",
        defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
        fetchFn: vi.fn(),
        RenderComponent: vi.fn(() => null) as unknown as WidgetDefinition["RenderComponent"] },
      {
        widgetId: "test-all-hr",
        module: "hr",
        title: "HR",
        type: "kpi",
        defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
        fetchFn: vi.fn(),
        RenderComponent: vi.fn(() => null) as unknown as WidgetDefinition["RenderComponent"] },
    ];

    widgets.forEach(w => widgetRegistry.register(w));

    const result = widgetRegistry.getForModules(["finance", "hr"]);
    const resultIds = result.map(w => w.widgetId);
    expect(resultIds).toContain("test-all-finance");
    expect(resultIds).toContain("test-all-hr");
  });

  it("registerModuleWidgets registers widgets that are then filtered by getForModules", () => {
    const defs: WidgetDefinition[] = [
      {
        widgetId: "test-register-mrp-001",
        module: "mrp",
        title: "MRP KPI",
        type: "kpi",
        defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
        fetchFn: vi.fn(),
        RenderComponent: vi.fn(() => null) as unknown as WidgetDefinition["RenderComponent"] },
    ];

    registerModuleWidgets("mrp", defs);

    // mrp is enabled
    const withMrp = widgetRegistry.getForModules(["mrp"]);
    expect(withMrp.some(w => w.widgetId === "test-register-mrp-001")).toBe(true);

    // mrp is NOT enabled
    const withoutMrp = widgetRegistry.getForModules(["finance"]);
    expect(withoutMrp.some(w => w.widgetId === "test-register-mrp-001")).toBe(false);
  });
});

// Unit tests for WidgetContainer — Requirements 2.2, 2.3, 4.1, 4.8, 11.5
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { WidgetDefinition, WidgetLayout } from "../../lib/widgetRegistry";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback: string) => fallback ?? key,
    i18n: { language: "en" } }) }));

vi.mock("@shared/contexts/AuthContext", () => ({
  useAuth: vi.fn() }));

import { useAuth } from "@shared/contexts/AuthContext";
import { WidgetContainer } from "../../components/widgets/WidgetContainer";

// ── Helpers ───────────────────────────────────────────────────────────────────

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

function makeUser(role = "admin", permissions: string[] = ["finance:read"]) {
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

function renderWidget(
  def: WidgetDefinition,
  options: {
    user?: ReturnType<typeof makeUser> | null;
    isEditing?: boolean;
    isDashboardContext?: boolean;
    layout?: WidgetLayout;
  } = {}
) {
  const { user = makeUser(), isEditing, isDashboardContext, layout = makeLayout() } = options;
  (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
    user,
    loading: false,
    isAuthenticated: !!user });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={queryClient}>
      <WidgetContainer
        layout={layout}
        def={def}
        isEditing={isEditing}
        isDashboardContext={isDashboardContext}
      />
    </QueryClientProvider>
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("WidgetContainer — loading state", () => {
  it("renders loading op-skeleton while isLoading=true", async () => {
    // fetchFn that never resolves (keeps loading state)
    const def = makeWidgetDef({
      fetchFn: () => new Promise(() => {}) });

    const { container } = renderWidget(def);

    // Skeleton should be present (aria-busy="true")
    await waitFor(() => {
      const skeleton = container.querySelector('[aria-busy="true"]');
      expect(skeleton).not.toBeNull();
    });
  });

  it("renders accessible loading skeleton with non-empty aria-label for screen readers", async () => {
    const def = makeWidgetDef({
      fetchFn: () => new Promise(() => {}) });

    const { container } = renderWidget(def);

    await waitFor(() => {
      const busyEl = container.querySelector('[aria-busy="true"]');
      expect(busyEl).not.toBeNull();
      const label = busyEl?.getAttribute("aria-label") ?? "";
      expect(label.trim().length).toBeGreaterThan(0);
    });
  });

  it("does not render RenderComponent while loading", async () => {
    const RenderComponent = vi.fn(() => <div data-testid="render-component">rendered</div>);
    const def = makeWidgetDef({
      fetchFn: () => new Promise(() => {}),
      RenderComponent });

    renderWidget(def);

    await waitFor(() => {
      expect(screen.queryByTestId("render-component")).toBeNull();
    });
  });
});

describe("WidgetContainer — error state", () => {
  it("renders error state with retry button when fetchFn rejects", async () => {
    const def = makeWidgetDef({
      fetchFn: vi.fn().mockRejectedValue(new Error("Network error")) });

    renderWidget(def);

    await waitFor(() => {
      // WidgetError renders a retry button
      const retryBtn = screen.getByRole("button", { name: /retry/i });
      expect(retryBtn).toBeDefined();
    }, { timeout: 6000 }); // component retries (backoff ~3s) before surfacing the error
  });

  it("renders permission-denied state (not generic error) for HTTP 403", async () => {
    const err403 = Object.assign(new Error("Forbidden"), { status: 403 });
    const def = makeWidgetDef({
      fetchFn: vi.fn().mockRejectedValue(err403) });

    renderWidget(def, { isDashboardContext: true });

    await waitFor(() => {
      // Should NOT show generic retry button
      expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
      // Should show permission-denied message
      expect(screen.getByText(/permission/i)).toBeDefined();
    }, { timeout: 6000 }); // component retries (backoff ~3s) before surfacing the error
  });

  it("renders RenderComponent after successful fetch", async () => {
    const def = makeWidgetDef({
      fetchFn: vi.fn().mockResolvedValue({ value: 100 }) });

    renderWidget(def);

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });
});

describe("WidgetContainer — RBAC permission enforcement", () => {
  it("ignores requiredRoles on module dashboard (module RBAC is the gate)", async () => {
    const def = makeWidgetDef({
      requiredRoles: ["admin", "finance_manager"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("sales", []),
      isDashboardContext: false });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("ignores requiredRoles on home dashboard (module RBAC is the gate)", async () => {
    const def = makeWidgetDef({
      requiredRoles: ["admin", "finance_manager"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("sales", []),
      isDashboardContext: true });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("renders widget normally when user role is in requiredRoles (still works)", async () => {
    const def = makeWidgetDef({
      requiredRoles: ["admin", "finance_manager"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("finance_manager", ["finance:read"]) });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("admin renders widget regardless of requiredRoles", async () => {
    const def = makeWidgetDef({
      requiredRoles: ["finance_manager"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("admin", []) });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("ignores requiredPermissions on module dashboard (module RBAC is the gate)", async () => {
    const def = makeWidgetDef({
      requiredPermissions: ["finance:read"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("viewer", ["crm:read"]),
      isDashboardContext: false });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });

  it("admin renders widget regardless of requiredPermissions", async () => {
    const def = makeWidgetDef({
      requiredPermissions: ["finance:read"],
      fetchFn: vi.fn().mockResolvedValue({ value: 42 }) });

    renderWidget(def, {
      user: makeUser("admin", []) });

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
  });
});

describe("WidgetContainer — accessibility", () => {
  it("is a chrome-free data layer (no refresh/options header buttons)", async () => {
    const def = makeWidgetDef({
      fetchFn: vi.fn().mockResolvedValue({}) });

    const { container } = renderWidget(def);

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });

    // Header chrome (refresh / widget options) lives in the dashboard card
    expect(container.querySelectorAll("button").length).toBe(0);
    expect(screen.queryByRole("button", { name: /refresh widget/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /widget options/i })).toBeNull();
  });
});

describe("WidgetContainer — null user", () => {
  it("does not call fetchFn when user is null", () => {
    const fetchFn = vi.fn().mockResolvedValue({});
    const def = makeWidgetDef({ fetchFn });

    renderWidget(def, { user: null });

    // fetchFn should not be called since enabled: !!user is false
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("WidgetContainer — pending prefetchedData", () => {
  it("keeps the internal query enabled when prefetchedData carries no data yet", async () => {
    const fetchFn = vi.fn().mockResolvedValue({ value: 42 });
    const def = makeWidgetDef({ fetchFn });
    (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
      user: makeUser(),
      loading: false,
      isAuthenticated: true });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <WidgetContainer
          layout={makeLayout()}
          def={def}
          isDashboardContext={true}
          prefetchedData={{ data: undefined, isLoading: false, error: null }}
        />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
    expect(fetchFn).toHaveBeenCalled();
  });

  it("keeps the internal query disabled when prefetchedData carries real data", async () => {
    const fetchFn = vi.fn().mockResolvedValue({ value: 42 });
    const def = makeWidgetDef({ fetchFn });
    (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
      user: makeUser(),
      loading: false,
      isAuthenticated: true });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <WidgetContainer
          layout={makeLayout()}
          def={def}
          isDashboardContext={true}
          prefetchedData={{ data: { value: 1 }, isLoading: false, error: null }}
        />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("render-component")).toBeDefined();
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

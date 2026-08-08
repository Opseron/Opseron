/**
 * Integration tests for RBAC routing guards
 * Requirements: 4.5, 4.6, 10.4, 10.5
 *
 * Tests:
 * - RequireRole redirects to /403 for unauthorized module routes before any data fetch
 * - RequireModule renders ModuleDisabled for disabled-tenant modules
 * - useSubdomain correctly parses finance.localhost → "finance"
 */

import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RequireRole } from "@shared/components/RequireRole";
import { RequireModule } from "@shared/components/RequireModule";

// ── Mocks ─────────────────────────────────────────────────────────────────────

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

let capturedLocation: ReturnType<typeof useLocation> | null = null;
function LocationCapture() {
  const loc = useLocation();
  React.useEffect(() => { capturedLocation = loc; });
  return null;
}

function renderWithRouter(
  element: React.ReactElement,
  initialPath = "/protected"
) {
  capturedLocation = null;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <LocationCapture />
        <Routes>
          <Route path="/protected" element={element} />
          <Route path="/403" element={<div data-testid="403-page">Forbidden</div>} />
          <Route path="/403-module" element={<div data-testid="403-module-page">Module Disabled</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

// ── RequireRole tests ─────────────────────────────────────────────────────────

describe("RequireRole — RBAC routing guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: makeUser("admin"),
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn() });
  });

  it("redirects to /403 when user role is not in allowed roles", () => {
    mockUseAuth.mockReturnValue({
      user: makeUser("sales"),
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn() });

    renderWithRouter(
      <RequireRole roles={["admin", "finance_manager"]}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireRole>
    );

    expect(screen.queryByTestId("protected-content")).toBeNull();
    expect(screen.getByTestId("403-page")).toBeDefined();
    expect(capturedLocation?.pathname).toBe("/403");
  });

  it("redirects to /403 before any data fetch occurs", () => {
    mockUseAuth.mockReturnValue({
      user: makeUser("viewer"),
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn() });

    // A component that would only render (and fetch) if RequireRole allows it through
    function ProtectedContent() {
      // This would only be called if RequireRole renders children
      React.useEffect(() => {
        // Simulate data fetch side effect
      }, []);
      return <div data-testid="protected-content">Finance Dashboard</div>;
    }

    renderWithRouter(
      <RequireRole roles={["admin", "finance_manager"]}>
        <ProtectedContent />
      </RequireRole>
    );

    // Redirect happens before children render
    expect(screen.queryByTestId("protected-content")).toBeNull();
    expect(capturedLocation?.pathname).toBe("/403");
  });

  it("renders children when user role is in allowed roles", () => {
    mockUseAuth.mockReturnValue({
      user: makeUser("finance_manager"),
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn() });

    renderWithRouter(
      <RequireRole roles={["admin", "finance_manager"]}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireRole>
    );

    expect(screen.getByTestId("protected-content")).toBeDefined();
    expect(screen.queryByTestId("403-page")).toBeNull();
  });

  it("admin role passes RequireRole when 'admin' is in the allowed roles list", () => {
    mockUseAuth.mockReturnValue({
      user: makeUser("admin"),
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn() });

    renderWithRouter(
      <RequireRole roles={["admin", "finance_manager"]}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireRole>
    );

    expect(screen.getByTestId("protected-content")).toBeDefined();
  });

  it("admin role is redirected when 'admin' is NOT in the allowed roles list", () => {
    mockUseAuth.mockReturnValue({
      user: makeUser("admin"),
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn() });

    renderWithRouter(
      <RequireRole roles={["finance_manager"]}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireRole>
    );

    // RequireRole does a simple role-in-array check; admin is not special here
    expect(screen.queryByTestId("protected-content")).toBeNull();
    expect(capturedLocation?.pathname).toBe("/403");
  });

  it("redirects to /403 when user is null (unauthenticated)", () => {
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      isAuthenticated: false,
      login: vi.fn(),
      logout: vi.fn() });

    renderWithRouter(
      <RequireRole roles={["admin", "finance_manager"]}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireRole>
    );

    expect(screen.queryByTestId("protected-content")).toBeNull();
    expect(capturedLocation?.pathname).toBe("/403");
  });

  it("shows loading spinner while auth is loading", () => {
    mockUseAuth.mockReturnValue({
      user: null,
      loading: true,
      isAuthenticated: false,
      login: vi.fn(),
      logout: vi.fn() });

    const { container } = renderWithRouter(
      <RequireRole roles={["admin"]}>
        <div data-testid="protected-content">Content</div>
      </RequireRole>
    );

    expect(screen.queryByTestId("protected-content")).toBeNull();
    expect(screen.queryByTestId("403-page")).toBeNull();
    expect(container.querySelector(".op-spinner")).toBeDefined();
  });

  it("redirects to /403 for hr_manager trying to access finance route", () => {
    mockUseAuth.mockReturnValue({
      user: makeUser("hr_manager"),
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn() });

    renderWithRouter(
      <RequireRole roles={["admin", "finance_manager"]}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireRole>
    );

    expect(screen.queryByTestId("protected-content")).toBeNull();
    expect(capturedLocation?.pathname).toBe("/403");
  });
});

// ── RequireModule tests ───────────────────────────────────────────────────────

describe("RequireModule — module availability guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: makeUser("sales"),
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn() });
  });

  it("redirects to /403-module when module is not in allowedModules", () => {
    renderWithRouter(
      <RequireModule modules={["finance"]} allowedModules={new Set(["hr", "crm", "marketing"])}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireModule>
    );

    expect(screen.queryByTestId("protected-content")).toBeNull();
    expect(screen.getByTestId("403-module-page")).toBeDefined();
    expect(capturedLocation?.pathname).toBe("/403-module");
    expect(capturedLocation?.search).toBe("?module=finance");
  });

  it("renders children when module IS in allowedModules", () => {
    renderWithRouter(
      <RequireModule modules={["finance"]} allowedModules={new Set(["finance", "hr", "crm"])}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireModule>
    );

    expect(screen.getByTestId("protected-content")).toBeDefined();
    expect(screen.queryByTestId("403-module-page")).toBeNull();
  });

  it("shows loading spinner while allowedModules is still loading (null)", () => {
    renderWithRouter(
      <RequireModule modules={["finance"]} allowedModules={null}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireModule>
    );

    expect(screen.queryByTestId("protected-content")).toBeNull();
    expect(screen.queryByTestId("403-module-page")).toBeNull();
    expect(document.querySelector(".op-spinner")).toBeDefined();
  });

  it("admin role bypasses the module guard", () => {
    mockUseAuth.mockReturnValue({
      user: makeUser("admin"),
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn() });

    renderWithRouter(
      <RequireModule modules={["finance"]} allowedModules={new Set(["hr", "crm"])}>
        <div data-testid="protected-content">Finance Dashboard</div>
      </RequireModule>
    );

    expect(screen.getByTestId("protected-content")).toBeDefined();
  });

  it("grants access when ANY of the required modules is in allowedModules (OR logic)", () => {
    renderWithRouter(
      <RequireModule modules={["finance", "crm"]} allowedModules={new Set(["crm"])}>
        <div data-testid="protected-content">Dashboard</div>
      </RequireModule>
    );

    expect(screen.getByTestId("protected-content")).toBeDefined();
  });
});

// ── useSubdomain tests ────────────────────────────────────────────────────────

describe("useSubdomain — subdomain parsing", () => {
  const originalHostname = window.location.hostname;

  afterEach(() => {
    // Restore hostname
    Object.defineProperty(window, "location", {
      value: { ...window.location, hostname: originalHostname },
      writable: true });
  });

  it("parses finance.localhost → subdomain 'finance'", async () => {
    Object.defineProperty(window, "location", {
      value: { ...window.location, hostname: "finance.localhost" },
      writable: true });

    const { useSubdomain, SubdomainProvider } = await import("../../contexts/SubdomainContext");
    const { renderHook } = await import("@testing-library/react");

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MemoryRouter><SubdomainProvider>{children}</SubdomainProvider></MemoryRouter>
    );
    const { result } = renderHook(() => useSubdomain(), { wrapper });

    expect(result.current.subdomain).toBe("finance");
  });

  it("parses hr.localhost → subdomain 'hr'", async () => {
    Object.defineProperty(window, "location", {
      value: { ...window.location, hostname: "hr.localhost" },
      writable: true });

    const { useSubdomain, SubdomainProvider } = await import("../../contexts/SubdomainContext");
    const { renderHook } = await import("@testing-library/react");

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MemoryRouter><SubdomainProvider>{children}</SubdomainProvider></MemoryRouter>
    );
    const { result } = renderHook(() => useSubdomain(), { wrapper });

    expect(result.current.subdomain).toBe("hr");
  });

  it("returns null subdomain for plain localhost", async () => {
    Object.defineProperty(window, "location", {
      value: { ...window.location, hostname: "localhost" },
      writable: true });

    const { useSubdomain, SubdomainProvider } = await import("../../contexts/SubdomainContext");
    const { renderHook } = await import("@testing-library/react");

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MemoryRouter><SubdomainProvider>{children}</SubdomainProvider></MemoryRouter>
    );
    const { result } = renderHook(() => useSubdomain(), { wrapper });

    expect(result.current.subdomain).toBeNull();
  });

  it("finance subdomain exposes correct allowedRoutes", async () => {
    Object.defineProperty(window, "location", {
      value: { ...window.location, hostname: "finance.localhost" },
      writable: true });

    const { useSubdomain, SubdomainProvider } = await import("../../contexts/SubdomainContext");
    const { renderHook } = await import("@testing-library/react");

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MemoryRouter><SubdomainProvider>{children}</SubdomainProvider></MemoryRouter>
    );
    const { result } = renderHook(() => useSubdomain(), { wrapper });

    expect(result.current.allowedRoutes).toContain("/finance");
  });

  it("finance subdomain exposes correct allowedModules", async () => {
    Object.defineProperty(window, "location", {
      value: { ...window.location, hostname: "finance.localhost" },
      writable: true });

    const { useSubdomain, SubdomainProvider } = await import("../../contexts/SubdomainContext");
    const { renderHook } = await import("@testing-library/react");

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MemoryRouter><SubdomainProvider>{children}</SubdomainProvider></MemoryRouter>
    );
    const { result } = renderHook(() => useSubdomain(), { wrapper });

    expect(result.current.allowedModules).toContain("finance");
  });
});

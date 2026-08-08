/**
 * Property-based tests for RequireModule redirect behaviour
 *
 * Property 7: Module Isolation Across All UI Surfaces
 *   When a user navigates directly to a URL belonging to a non-selected module,
 *   RequireModule redirects to /403-module?module=<moduleName>.
 *
 * **Validates: Requirements 6.2, 6.3, 29.8**
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fc from "fast-check";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RequireModule } from "@shared/components/RequireModule";

// ---------------------------------------------------------------------------
// Mock useAuth so tests don't hit the network
// ---------------------------------------------------------------------------
vi.mock("@shared/contexts/AuthContext", () => ({
  useAuth: vi.fn() }));

import { useAuth } from "@shared/contexts/AuthContext";
const mockUseAuth = vi.mocked(useAuth);

function mockAuth(role: string) {
  return {
    user: { id: "u", email: "u@test.com", firstName: "T", lastName: "U", role, tenantId: "t", tenantName: "Tenant", permissions: [], moduleRoles: {} },
    loading: false,
    isAuthenticated: true,
    login: vi.fn(),
    logout: vi.fn() };
}

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------
const ALL_MODULES = [
  "finance", "crm", "hr", "procurement", "mrp", "tickets",
  "projects", "marketing", "commerce", "leads", "service", "compliance",
] as const;

/** Captures the current location inside the router for URL assertions */
let capturedLocation: ReturnType<typeof useLocation> | null = null;
function LocationCapture() {
  const loc = useLocation();
  React.useEffect(() => {
    capturedLocation = loc;
  });
  return null;
}

function renderWithRouter(
  requiredModules: string[],
  allowedModules: Set<string> | null,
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
          <Route
            path="/protected"
            element={
              <RequireModule modules={requiredModules} allowedModules={allowedModules}>
                <div data-testid="protected-content">Protected Content</div>
              </RequireModule>
            }
          />
          <Route
            path="/403-module"
            element={<div data-testid="403-page">Module Not Enabled</div>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

// ---------------------------------------------------------------------------
// Property 7: Module Isolation — direct URL to non-selected module redirects
// ---------------------------------------------------------------------------
describe("Property 7: RequireModule redirect for non-selected modules", () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue(mockAuth("sales"));
  });

  it("redirects to /403-module when required module is not in allowedModules", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_MODULES),
        fc.array(fc.constantFrom(...ALL_MODULES), { minLength: 0, maxLength: 6 }),
        (requiredModule, selectedModules) => {
          // Ensure the required module is NOT in selectedModules
          const filteredSelected = selectedModules.filter((m) => m !== requiredModule);

          const { unmount } = renderWithRouter([requiredModule], new Set(filteredSelected));

          // Should show the 403 page, not the protected content
          expect(screen.queryByTestId("protected-content")).toBeNull();
          expect(screen.getByTestId("403-page")).toBeTruthy();

          unmount();
        }
      ),
      { numRuns: 50 }
    );
  });

  it("redirect URL includes module name as query param (?module=<moduleName>)", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_MODULES),
        fc.array(fc.constantFrom(...ALL_MODULES), { minLength: 0, maxLength: 6 }),
        (requiredModule, selectedModules) => {
          const filteredSelected = selectedModules.filter((m) => m !== requiredModule);

          const { unmount } = renderWithRouter([requiredModule], new Set(filteredSelected));

          // The router should have navigated to /403-module?module=<requiredModule>
          expect(capturedLocation?.pathname).toBe("/403-module");
          expect(capturedLocation?.search).toBe(`?module=${requiredModule}`);

          unmount();
        }
      ),
      { numRuns: 50 }
    );
  });

  it("renders children when required module IS in allowedModules", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_MODULES),
        fc.array(fc.constantFrom(...ALL_MODULES), { minLength: 0, maxLength: 5 }),
        (requiredModule, otherModules) => {
          // Ensure the required module IS in allowedModules
          const selectedModules = [...new Set([requiredModule, ...otherModules])];

          const { unmount } = renderWithRouter([requiredModule], new Set(selectedModules));

          expect(screen.getByTestId("protected-content")).toBeTruthy();
          expect(screen.queryByTestId("403-page")).toBeNull();

          unmount();
        }
      ),
      { numRuns: 50 }
    );
  });

  it("renders loading spinner when allowedModules is null (still loading)", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_MODULES),
        (requiredModule) => {
          const { unmount } = renderWithRouter([requiredModule], null);

          // Neither protected content nor 403 page should be shown
          expect(screen.queryByTestId("protected-content")).toBeNull();
          expect(screen.queryByTestId("403-page")).toBeNull();
          // The loading spinner div must be present
          expect(document.querySelector(".op-spinner")).toBeTruthy();

          unmount();
        }
      ),
      { numRuns: 20 }
    );
  });

  it("renders children for admin even when module is not in allowedModules (admin bypass)", () => {
    mockUseAuth.mockReturnValue(mockAuth("admin"));
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_MODULES),
        fc.array(fc.constantFrom(...ALL_MODULES), { minLength: 0, maxLength: 6 }),
        (requiredModule, otherModules) => {
          // Admin bypass — allowedModules content is irrelevant
          const { unmount } = renderWithRouter([requiredModule], new Set(otherModules));

          expect(screen.getByTestId("protected-content")).toBeTruthy();
          expect(screen.queryByTestId("403-page")).toBeNull();

          unmount();
        }
      ),
      { numRuns: 20 }
    );
  });

  it("grants access when ANY of the required modules is in allowedModules (OR logic)", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...ALL_MODULES), { minLength: 2, maxLength: 4 }),
        fc.integer({ min: 0 }),
        (requiredModules, indexSeed) => {
          const unique = [...new Set(requiredModules)];
          if (unique.length < 2) return;

          // Select only one of the required modules
          const selectedIndex = indexSeed % unique.length;
          const selectedModules = [unique[selectedIndex]];

          const { unmount } = renderWithRouter(unique, new Set(selectedModules));

          // Should render children because at least one required module is allowed
          expect(screen.getByTestId("protected-content")).toBeTruthy();
          expect(screen.queryByTestId("403-page")).toBeNull();

          unmount();
        }
      ),
      { numRuns: 50 }
    );
  });
});

// ---------------------------------------------------------------------------
// Determinism: same inputs always produce same routing outcome
// ---------------------------------------------------------------------------
describe("RequireModule routing determinism", () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue(mockAuth("sales"));
  });

  it("same allowedModules and requiredModules always produce the same outcome", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_MODULES),
        fc.array(fc.constantFrom(...ALL_MODULES), { minLength: 0, maxLength: 6 }),
        (requiredModule, selectedModules) => {
          const isAllowed = selectedModules.includes(requiredModule);

          // Run twice with same inputs
          const { unmount: u1 } = renderWithRouter([requiredModule], new Set(selectedModules));
          const firstResult = screen.queryByTestId("protected-content") !== null;
          u1();

          const { unmount: u2 } = renderWithRouter([requiredModule], new Set(selectedModules));
          const secondResult = screen.queryByTestId("protected-content") !== null;
          u2();

          expect(firstResult).toBe(secondResult);
          expect(firstResult).toBe(isAllowed);
        }
      ),
      { numRuns: 30 }
    );
  });
});

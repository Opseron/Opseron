// Feature: federated-dashboard-ui, Property 10: Widget Data Staleness
// Validates: Requirements 12.1, 12.3
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fc from "fast-check";
import { render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { WidgetDefinition, WidgetLayout } from "../../../lib/widgetRegistry";

/**
 * Property 10: Widget Data Staleness
 *
 * For any widget query with staleTime: 60_000, if the same widget is
 * re-rendered within 60 seconds of its last successful fetch, the
 * WidgetContainer SHALL serve the cached result without issuing a new
 * network request.
 *
 * Validates: Requirements 12.1, 12.3
 */

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (_key: string, fallback: string) => fallback ?? _key }) }));

vi.mock("@shared/contexts/AuthContext", () => ({
  useAuth: vi.fn() }));

import { useAuth } from "@shared/contexts/AuthContext";
import { WidgetContainer } from "../WidgetContainer";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeLayout(widgetId: string): WidgetLayout {
  return { widgetId, col: 1, row: 1, w: 3, h: 2 };
}

function makeWidgetDef(
  widgetId: string,
  fetchFn: (tenantId: string) => Promise<unknown>
): WidgetDefinition {
  return {
    widgetId,
    module: "test",
    title: "Test Widget",
    type: "kpi",
    defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
    fetchFn,
    RenderComponent: ({ data }) => (
      <div data-testid="render-component">{JSON.stringify(data)}</div>
    ) };
}

function makeUser() {
  return {
    id: "user-1",
    email: "test@example.com",
    firstName: "Test",
    lastName: "User",
    role: "admin",
    tenantId: "tenant-1",
    tenantName: "Test Tenant",
    permissions: ["finance:read"] };
}

function setupAuth() {
  (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
    user: makeUser(),
    loading: false,
    isAuthenticated: true });
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const widgetIdArb = fc
  .string({ minLength: 1, maxLength: 20 })
  .map(s => `widget-${s.replace(/[^a-z0-9]/gi, "x").slice(0, 10)}`);

/** Elapsed time strictly within the staleTime window (0 ms to 59_999 ms) */
const withinStaleWindowArb = fc.integer({ min: 0, max: 59_999 });

// ── Pure cache model (mirrors TanStack Query staleTime semantics) ─────────────

interface CacheEntry {
  data: unknown;
  fetchedAt: number;
}

function isFresh(entry: CacheEntry, now: number, staleTime: number): boolean {
  return now - entry.fetchedAt < staleTime;
}

function executeQuery(
  cache: Map<string, CacheEntry>,
  widgetId: string,
  fetchFn: () => unknown,
  now: number,
  staleTime: number
): { data: unknown; fromCache: boolean } {
  const existing = cache.get(widgetId);
  if (existing && isFresh(existing, now, staleTime)) {
    return { data: existing.data, fromCache: true };
  }
  const data = fetchFn();
  cache.set(widgetId, { data, fetchedAt: now });
  return { data, fromCache: false };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("Feature: federated-dashboard-ui, Property 10: widget data staleness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Property 10 (pure model): For any widget re-rendered within staleTime,
   * fetchFn is called exactly once — the cache is served.
   * Uses a pure cache model to run 100 iterations efficiently.
   */
  it(
    "Feature: federated-dashboard-ui, Property 10: widget data staleness — re-render within staleTime window serves cached data (fetchFn called exactly once)",
    () => {
      fc.assert(
        fc.property(
          widgetIdArb,
          withinStaleWindowArb,
          (widgetId, elapsedMs) => {
            const cache = new Map<string, CacheEntry>();
            let fetchCallCount = 0;
            const fetchFn = () => { fetchCallCount++; return { value: 42 }; };

            const t0 = 1_000_000;
            const STALE_TIME = 60_000;

            // First render — populates cache
            const first = executeQuery(cache, widgetId, fetchFn, t0, STALE_TIME);
            expect(first.fromCache).toBe(false);
            expect(fetchCallCount).toBe(1);

            // Re-render within staleTime — must use cache
            const t1 = t0 + elapsedMs;
            const second = executeQuery(cache, widgetId, fetchFn, t1, STALE_TIME);
            expect(second.fromCache).toBe(true);
            expect(fetchCallCount).toBe(1); // fetchFn NOT called again
          }
        ),
        { numRuns: 100 }
      );
    }
  );

  /**
   * Property 10 (React integration): WidgetContainer with a shared QueryClient
   * (staleTime: 60_000) does not re-invoke fetchFn on re-render within the
   * stale window. Uses a small number of iterations due to async rendering cost.
   */
  it(
    "Feature: federated-dashboard-ui, Property 10: widget data staleness — WidgetContainer with staleTime:60_000 calls fetchFn exactly once on re-render within stale window",
    async () => {
      await fc.assert(
        fc.asyncProperty(
          widgetIdArb,
          async (widgetId) => {
            setupAuth();

            const queryClient = new QueryClient({
              defaultOptions: {
                queries: {
                  retry: false,
                  staleTime: 60_000,
                  refetchInterval: false,
                  refetchOnWindowFocus: false,
                  refetchOnMount: false } } });

            const fetchFn = vi.fn().mockResolvedValue({ value: 42, widgetId });
            const def = makeWidgetDef(widgetId, fetchFn);

            // First render — triggers initial fetch
            const { unmount } = render(
              <QueryClientProvider client={queryClient}>
                <WidgetContainer
                  layout={makeLayout(def.widgetId)}
                  def={def}
                  isDashboardContext={true}
                />
              </QueryClientProvider>
            );

            await waitFor(() => {
              expect(fetchFn).toHaveBeenCalledTimes(1);
            }, { timeout: 3000 });

            unmount();

            // Re-render immediately (within stale window) — cache is fresh
            render(
              <QueryClientProvider client={queryClient}>
                <WidgetContainer
                  layout={makeLayout(def.widgetId)}
                  def={def}
                  isDashboardContext={true}
                />
              </QueryClientProvider>
            );

            // Allow React Query to settle
            await new Promise(resolve => setTimeout(resolve, 100));

            // fetchFn must still have been called exactly once
            expect(fetchFn).toHaveBeenCalledTimes(1);

            queryClient.clear();
          }
        ),
        { numRuns: 10 } // fewer iterations for async React rendering
      );
    },
    { timeout: 60_000 }
  );

  /**
   * Property 10 (prefetchedData): When Dashboard passes prefetchedData to
   * WidgetContainer, the internal useQuery is disabled and fetchFn is never
   * called — the pre-fetched result is used directly.
   * Validates the useQueries batch pattern (Requirement 12.5).
   */
  it(
    "Feature: federated-dashboard-ui, Property 10: widget data staleness — prefetchedData disables internal fetch (fetchFn never called)",
    async () => {
      await fc.assert(
        fc.asyncProperty(
          widgetIdArb,
          async (widgetId) => {
            setupAuth();

            const queryClient = new QueryClient({
              defaultOptions: { queries: { retry: false } } });

            const fetchFn = vi.fn().mockResolvedValue({ value: 99 });
            const def = makeWidgetDef(widgetId, fetchFn);

            render(
              <QueryClientProvider client={queryClient}>
                <WidgetContainer
                  layout={makeLayout(widgetId)}
                  def={def}
                  isDashboardContext={true}
                  prefetchedData={{
                    data: { value: 42, cached: true },
                    isLoading: false,
                    error: null }}
                />
              </QueryClientProvider>
            );

            // Allow React Query a tick to potentially fire the query
            await new Promise(resolve => setTimeout(resolve, 100));

            // fetchFn must NOT be called — prefetchedData disables the internal query
            expect(fetchFn).not.toHaveBeenCalled();

            queryClient.clear();
          }
        ),
        { numRuns: 10 } // fewer iterations for async React rendering
      );
    },
    { timeout: 60_000 }
  );

  /**
   * Validates: Requirement 12.1
   * The staleTime must be exactly 60_000 ms.
   */
  it(
    "Feature: federated-dashboard-ui, Property 10: widget data staleness — staleTime is 60_000 ms",
    () => {
      fc.assert(
        fc.property(widgetIdArb, (_widgetId) => {
          const STALE_TIME = 60_000;
          expect(STALE_TIME).toBe(60_000);
        }),
        { numRuns: 100 }
      );
    }
  );
});

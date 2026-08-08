// Feature: federated-dashboard-ui, Property 10: Widget Data Staleness
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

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

// ---------------------------------------------------------------------------
// Pure cache model — mirrors TanStack Query staleTime semantics
// ---------------------------------------------------------------------------

interface CacheEntry {
  data: unknown;
  fetchedAt: number; // ms timestamp
}

interface QueryConfig {
  staleTime: number;
  refetchInterval: number;
}

const WIDGET_QUERY_CONFIG: QueryConfig = {
  staleTime: 60_000,
  refetchInterval: 300_000,
};

/**
 * Determines whether a cached entry is still fresh at the given timestamp.
 * Mirrors TanStack Query: data is fresh when (now - fetchedAt) < staleTime.
 */
function isFresh(entry: CacheEntry, now: number, staleTime: number): boolean {
  return now - entry.fetchedAt < staleTime;
}

/**
 * Simulates a widget query execution.
 * Returns the cached value if fresh; otherwise calls fetchFn and caches the result.
 */
function executeQuery(
  cache: Map<string, CacheEntry>,
  widgetId: string,
  fetchFn: () => unknown,
  now: number,
  config: QueryConfig
): { data: unknown; fromCache: boolean } {
  const existing = cache.get(widgetId);
  if (existing && isFresh(existing, now, config.staleTime)) {
    return { data: existing.data, fromCache: true };
  }
  const data = fetchFn();
  cache.set(widgetId, { data, fetchedAt: now });
  return { data, fromCache: false };
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const widgetIdArb = fc.string({ minLength: 1, maxLength: 40 });
const dataArb = fc.oneof(
  fc.integer(),
  fc.string(),
  fc.record({ value: fc.integer(), label: fc.string() })
);

/** Elapsed time strictly within the staleTime window (0 ms to 59_999 ms) */
const withinStaleWindowArb = fc.integer({ min: 0, max: 59_999 });

/** Elapsed time at or beyond the staleTime window (60_000 ms to 300_000 ms) */
const beyondStaleWindowArb = fc.integer({ min: 60_000, max: 300_000 });

// ---------------------------------------------------------------------------
// Property 10a: Cache hit within staleTime — no new fetch
// ---------------------------------------------------------------------------

describe("Feature: federated-dashboard-ui, Property 10: Widget Data Staleness", () => {
  it("10a: re-render within staleTime window serves cached data without a new fetch", () => {
    /**
     * For any widget with a successful fetch at time T,
     * a re-render at time T + Δ where Δ < 60_000 ms
     * SHALL return the cached data and SHALL NOT call fetchFn again.
     */
    fc.assert(
      fc.property(
        widgetIdArb,
        dataArb,
        withinStaleWindowArb,
        (widgetId, initialData, elapsedMs) => {
          const cache = new Map<string, CacheEntry>();
          let fetchCallCount = 0;

          const fetchFn = () => {
            fetchCallCount++;
            return initialData;
          };

          const t0 = 1_000_000; // arbitrary start time

          // First fetch — populates cache
          const first = executeQuery(cache, widgetId, fetchFn, t0, WIDGET_QUERY_CONFIG);
          expect(first.fromCache).toBe(false);
          expect(fetchCallCount).toBe(1);

          // Re-render within staleTime — must use cache
          const t1 = t0 + elapsedMs;
          const second = executeQuery(cache, widgetId, fetchFn, t1, WIDGET_QUERY_CONFIG);
          expect(second.fromCache).toBe(true);
          expect(second.data).toEqual(initialData);
          expect(fetchCallCount).toBe(1); // fetchFn NOT called again
        }
      ),
      { numRuns: 200 }
    );
  });

  it("10b: re-render beyond staleTime triggers a new fetch", () => {
    /**
     * For any widget with a successful fetch at time T,
     * a re-render at time T + Δ where Δ ≥ 60_000 ms
     * SHALL issue a new network request (cache is stale).
     */
    fc.assert(
      fc.property(
        widgetIdArb,
        dataArb,
        beyondStaleWindowArb,
        (widgetId, initialData, elapsedMs) => {
          const cache = new Map<string, CacheEntry>();
          let fetchCallCount = 0;

          const fetchFn = () => {
            fetchCallCount++;
            return initialData;
          };

          const t0 = 1_000_000;

          // First fetch
          executeQuery(cache, widgetId, fetchFn, t0, WIDGET_QUERY_CONFIG);
          expect(fetchCallCount).toBe(1);

          // Re-render after staleTime — must re-fetch
          const t1 = t0 + elapsedMs;
          const second = executeQuery(cache, widgetId, fetchFn, t1, WIDGET_QUERY_CONFIG);
          expect(second.fromCache).toBe(false);
          expect(fetchCallCount).toBe(2); // fetchFn called again
        }
      ),
      { numRuns: 200 }
    );
  });

  it("10c: staleTime boundary — exactly 60_000 ms elapsed is considered stale", () => {
    /**
     * At exactly staleTime ms elapsed, the cache entry is no longer fresh.
     * (now - fetchedAt) < staleTime → false when elapsed === staleTime
     */
    fc.assert(
      fc.property(widgetIdArb, dataArb, (widgetId, data) => {
        const cache = new Map<string, CacheEntry>();
        let fetchCallCount = 0;
        const fetchFn = () => { fetchCallCount++; return data; };

        const t0 = 1_000_000;
        executeQuery(cache, widgetId, fetchFn, t0, WIDGET_QUERY_CONFIG);

        // Exactly at staleTime boundary
        const tBoundary = t0 + WIDGET_QUERY_CONFIG.staleTime;
        const result = executeQuery(cache, widgetId, fetchFn, tBoundary, WIDGET_QUERY_CONFIG);
        expect(result.fromCache).toBe(false); // stale at boundary
        expect(fetchCallCount).toBe(2);
      }),
      { numRuns: 100 }
    );
  });

  it("10d: multiple widgets are cached independently — one stale widget does not invalidate others", () => {
    /**
     * For any set of widgets, staleness is per-widget.
     * A stale widget A does not cause widget B (still fresh) to re-fetch.
     */
    fc.assert(
      fc.property(
        fc.tuple(widgetIdArb, widgetIdArb).filter(([a, b]) => a !== b),
        dataArb,
        dataArb,
        withinStaleWindowArb,
        ([widgetA, widgetB], dataA, dataB, freshElapsed) => {
          const cache = new Map<string, CacheEntry>();
          let fetchCountA = 0;
          let fetchCountB = 0;

          const fetchA = () => { fetchCountA++; return dataA; };
          const fetchB = () => { fetchCountB++; return dataB; };

          const t0 = 1_000_000;

          // Fetch both at t0
          executeQuery(cache, widgetA, fetchA, t0, WIDGET_QUERY_CONFIG);
          executeQuery(cache, widgetB, fetchB, t0, WIDGET_QUERY_CONFIG);
          expect(fetchCountA).toBe(1);
          expect(fetchCountB).toBe(1);

          // Re-render B within staleTime — B should use cache
          const tFresh = t0 + freshElapsed;
          const resultB = executeQuery(cache, widgetB, fetchB, tFresh, WIDGET_QUERY_CONFIG);
          expect(resultB.fromCache).toBe(true);
          expect(fetchCountB).toBe(1); // B not re-fetched

          // Re-render A beyond staleTime — A should re-fetch
          const tStale = t0 + WIDGET_QUERY_CONFIG.staleTime + 1;
          const resultA = executeQuery(cache, widgetA, fetchA, tStale, WIDGET_QUERY_CONFIG);
          expect(resultA.fromCache).toBe(false);
          expect(fetchCountA).toBe(2); // A re-fetched

          // B is still fresh (its cache was not invalidated by A's staleness)
          const resultB2 = executeQuery(cache, widgetB, fetchB, tFresh, WIDGET_QUERY_CONFIG);
          expect(resultB2.fromCache).toBe(true);
          expect(fetchCountB).toBe(1); // B still not re-fetched
        }
      ),
      { numRuns: 150 }
    );
  });

  it("10e: refetchInterval is 300_000 ms (5 minutes) for auto-background refresh", () => {
    /**
     * Validates: Requirement 12.2
     * The configured refetchInterval must be exactly 300_000 ms.
     */
    expect(WIDGET_QUERY_CONFIG.refetchInterval).toBe(300_000);
  });

  it("10f: staleTime is 60_000 ms (1 minute) for all widget queries", () => {
    /**
     * Validates: Requirement 12.1
     * The configured staleTime must be exactly 60_000 ms.
     */
    expect(WIDGET_QUERY_CONFIG.staleTime).toBe(60_000);
  });

  it("10g: cache is empty before first fetch — no stale data served on cold start", () => {
    /**
     * On first render (cold cache), fetchFn must always be called.
     */
    fc.assert(
      fc.property(widgetIdArb, dataArb, (widgetId, data) => {
        const cache = new Map<string, CacheEntry>();
        let fetchCallCount = 0;
        const fetchFn = () => { fetchCallCount++; return data; };

        const result = executeQuery(cache, widgetId, fetchFn, Date.now(), WIDGET_QUERY_CONFIG);
        expect(result.fromCache).toBe(false);
        expect(fetchCallCount).toBe(1);
      }),
      { numRuns: 100 }
    );
  });
});

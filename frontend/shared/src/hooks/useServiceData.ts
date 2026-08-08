import { useState, useEffect, useCallback, useRef } from "react";

export interface UseServiceDataOptions {
  /** How many ms before data is considered stale. Default: 30_000 (30s). */
  staleTtlMs?: number;
  /** Whether to apply optimistic updates via the returned `optimisticUpdate` helper. */
  optimistic?: boolean;
  /** Extra headers to include in every fetch (e.g. x-tenant-id). */
  headers?: Record<string, string>;
  /** Whether to skip the initial fetch. */
  enabled?: boolean;
}

export interface UseServiceDataResult<T> {
  data: T | undefined;
  isLoading: boolean;
  isStale: boolean;
  isRefreshing: boolean;
  error: Error | null;
  refresh: () => void;
  /** Apply an optimistic update to local state before the server responds. */
  optimisticUpdate: (updater: (prev: T | undefined) => T) => void;
  /** Revert the last optimistic update (called on server error). */
  revertOptimistic: () => void;
}

/**
 * Generic data-fetching hook with stale-indicator support.
 *
 * Satisfies R4.1 (loading skeleton), R4.4 (stale indicator after 30s),
 * R4.5 (manual refresh), R4.7 (non-blocking background fetches).
 *
 * Usage:
 *   const { data, isLoading, isStale, refresh } = useServiceData<Account[]>(
 *     "/api/crm/accounts",
 *     { staleTtlMs: 30_000, optimistic: true }
 *   );
 */
export function useServiceData<T = unknown>(
  endpoint: string,
  options: UseServiceDataOptions = {},
): UseServiceDataResult<T> {
  const {
    staleTtlMs = 30_000,
    optimistic = false,
    headers = {},
    enabled = true,
  } = options;

  const [data, setData] = useState<T | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(enabled);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isStale, setIsStale] = useState<boolean>(false);
  const [error, setError] = useState<Error | null>(null);

  // Track the timestamp of the last successful fetch
  const lastFetchedAt = useRef<number | null>(null);
  // Store pre-optimistic snapshot for revert
  const preOptimisticSnapshot = useRef<T | undefined>(undefined);
  // Stale timer ref
  const staleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // AbortController for in-flight requests
  const abortRef = useRef<AbortController | null>(null);

  const scheduleStaleCheck = useCallback(() => {
    if (staleTimerRef.current) clearTimeout(staleTimerRef.current);
    setIsStale(false);
    staleTimerRef.current = setTimeout(() => {
      setIsStale(true);
    }, staleTtlMs);
  }, [staleTtlMs]);

  const fetchData = useCallback(
    async (isBackground = false) => {
      if (!enabled) return;

      // Cancel any in-flight request
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!isBackground) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setError(null);

      try {
        const tenantId = typeof localStorage !== "undefined"
          ? (localStorage.getItem("tenantId") ?? undefined)
          : undefined;

        const mergedHeaders: Record<string, string> = {
          "Content-Type": "application/json",
          ...headers,
        };
        if (tenantId) mergedHeaders["x-tenant-id"] = tenantId;

        const res = await fetch(endpoint, {
          headers: mergedHeaders,
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }

        const json = (await res.json()) as T;
        setData(json);
        lastFetchedAt.current = Date.now();
        scheduleStaleCheck();
      } catch (err: unknown) {
        if ((err as Error).name === "AbortError") return;
        setError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [endpoint, enabled, staleTtlMs, scheduleStaleCheck],
  );

  // Initial fetch
  useEffect(() => {
    if (enabled) {
      void fetchData(false);
    }
    return () => {
      abortRef.current?.abort();
      if (staleTimerRef.current) clearTimeout(staleTimerRef.current);
    };
    // Re-run when endpoint or enabled changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, enabled]);

  const refresh = useCallback(() => {
    void fetchData(true);
  }, [fetchData]);

  const optimisticUpdate = useCallback(
    (updater: (prev: T | undefined) => T) => {
      if (!optimistic) return;
      preOptimisticSnapshot.current = data;
      setData((prev) => updater(prev));
    },
    [optimistic, data],
  );

  const revertOptimistic = useCallback(() => {
    if (preOptimisticSnapshot.current !== undefined) {
      setData(preOptimisticSnapshot.current);
      preOptimisticSnapshot.current = undefined;
    }
  }, []);

  return {
    data,
    isLoading,
    isStale,
    isRefreshing,
    error,
    refresh,
    optimisticUpdate,
    revertOptimistic,
  };
}

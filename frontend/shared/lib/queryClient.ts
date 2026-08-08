/**
 * Pre-configured TanStack Query client and cache helpers.
 */
import { QueryClient } from "@tanstack/react-query";

export const DEFAULT_STALE_TIME = 30 * 1000; // 30 seconds
export const DEFAULT_GC_TIME = 5 * 60 * 1000; // 5 minutes
export const DEFAULT_RETRY_COUNT = 2;
export const DEFAULT_RETRY_DELAY = (attempt: number) => Math.min(1000 * 2 ** attempt, 10000);
export const DEFAULT_DEDUP_INTERVAL = 2000; // 2 seconds

export function createQueryClient(options?: {
  staleTime?: number;
  gcTime?: number;
  retryCount?: number;
  refetchOnWindowFocus?: boolean;
}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: options?.staleTime ?? DEFAULT_STALE_TIME,
        gcTime: options?.gcTime ?? DEFAULT_GC_TIME,
        retry: options?.retryCount ?? DEFAULT_RETRY_COUNT,
        retryDelay: DEFAULT_RETRY_DELAY,
        refetchOnWindowFocus: options?.refetchOnWindowFocus ?? true,
        refetchOnReconnect: true,
        refetchOnMount: true,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

// Singleton for the app
export const appQueryClient = createQueryClient();

/**
 * Build stable query keys with consistent prefixes.
 */
export function queryKey(module: string, resource: string, params?: Record<string, unknown>): unknown[] {
  return [module, resource, params].filter((p) => p !== undefined);
}

/**
 * Mutation invalidation helper — invalidates all queries matching a prefix.
 */
export function invalidateModule(module: string) {
  return appQueryClient.invalidateQueries({ queryKey: [module] });
}

export function invalidateResource(module: string, resource: string) {
  return appQueryClient.invalidateQueries({ queryKey: [module, resource] });
}

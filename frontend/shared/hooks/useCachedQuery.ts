import { useQuery } from "@tanstack/react-query";
import type { UseQueryOptions, QueryKey } from "@tanstack/react-query";
import { DEFAULT_STALE_TIME, DEFAULT_RETRY_COUNT } from "../lib/queryClient";

type CachedQueryOptions<TData, TError = Error> = Omit<
  UseQueryOptions<TData, TError, TData, QueryKey>,
  "queryKey" | "queryFn"
> & {
  dedupInterval?: number;
};

export function useCachedQuery<TData, TError = Error>(
  key: QueryKey,
  fetcher: () => Promise<TData>,
  options?: CachedQueryOptions<TData, TError>,
) {
  return useQuery<TData, TError, TData, QueryKey>({
    queryKey: key,
    queryFn: fetcher,
    staleTime: options?.staleTime ?? DEFAULT_STALE_TIME,
    retry: options?.retry ?? DEFAULT_RETRY_COUNT,
    gcTime: options?.gcTime,
    refetchOnWindowFocus: options?.refetchOnWindowFocus ?? true,
    refetchInterval: options?.refetchInterval,
    enabled: options?.enabled,
    select: options?.select,
    placeholderData: options?.placeholderData,
  });
}

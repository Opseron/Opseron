import React, { useEffect, useState } from "react";
import { DataStaleBanner } from "./DataStaleBanner";

interface QueryStaleBannerProps {
  /** Timestamp (ms) of the last successful data fetch — use `dataUpdatedAt` from useQuery. */
  dataUpdatedAt: number;
  /** Callback to re-fetch data — use `refetch` from useQuery. */
  onRefresh: () => void;
  /** Whether a refetch is currently in progress. */
  isFetching?: boolean;
  /** How many ms before data is considered stale. Default: 30_000. */
  staleTtlMs?: number;
}

/**
 * Thin adapter that bridges TanStack Query's `dataUpdatedAt` with `DataStaleBanner`.
 *
 * Satisfies R4.4 — displays "Data may be out of sync" when data is >30s old.
 * Satisfies R4.5 — provides a manual Refresh action.
 *
 * Usage:
 *   const { data, dataUpdatedAt, refetch, isFetching } = useQuery(...)
 *   <QueryStaleBanner dataUpdatedAt={dataUpdatedAt} onRefresh={refetch} isFetching={isFetching} />
 */
export function QueryStaleBanner({
  dataUpdatedAt,
  onRefresh,
  isFetching = false,
  staleTtlMs = 30_000 }: QueryStaleBannerProps) {
  const [isStale, setIsStale] = useState(false);

  useEffect(() => {
    if (!dataUpdatedAt) return;

    // All state updates go through setTimeout to avoid synchronous setState-in-effect
    if (isFetching) {
      const id = setTimeout(() => setIsStale(false), 0);
      return () => clearTimeout(id);
    }

    const elapsed = Date.now() - dataUpdatedAt;
    const remaining = staleTtlMs - elapsed;

    if (remaining <= 0) {
      const id = setTimeout(() => setIsStale(true), 0);
      return () => clearTimeout(id);
    }

    // Not stale yet — schedule the transition
    const resetId = setTimeout(() => setIsStale(false), 0);
    const timerId = setTimeout(() => setIsStale(true), remaining);
    return () => { clearTimeout(resetId); clearTimeout(timerId); };
  }, [dataUpdatedAt, staleTtlMs, isFetching]);

  return (
    <DataStaleBanner
      isStale={isStale}
      onRefresh={onRefresh}
      isRefreshing={isFetching}
    />
  );
}

export default QueryStaleBanner;

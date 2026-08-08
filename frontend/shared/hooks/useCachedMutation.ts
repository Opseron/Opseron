import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseMutationOptions, QueryKey } from "@tanstack/react-query";

interface OptimisticUpdate<TData> {
  queryKey: QueryKey;
  updateFn: (old: TData) => TData;
}

export interface CachedMutationOptions<TData, TVariables, TError = Error>
  extends Omit<UseMutationOptions<TData, TError, TVariables>, "onMutate" | "onError" | "onSettled"> {
  /** Query keys to invalidate after success */
  invalidateKeys?: QueryKey[];
  /** Optimistic updates to apply on mutate, rolled back on error */
  optimisticUpdates?: OptimisticUpdate<TData>[];
  /** Called before mutation with the variables */
  onBeforeMutate?: (variables: TVariables) => void;
}

export function useCachedMutation<TData = unknown, TVariables = void, TError = Error>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  options: CachedMutationOptions<TData, TVariables, TError> = {},
) {
  const queryClient = useQueryClient();
  const { invalidateKeys, optimisticUpdates, onBeforeMutate, ...restOptions } = options;

  return useMutation<TData, TError, TVariables>({
    mutationFn,
    ...restOptions,
    onMutate: async (variables: TVariables) => {
      onBeforeMutate?.(variables);

      if (!optimisticUpdates?.length) return;

      // Cancel outgoing refetches to avoid overwriting optimistic state
      for (const update of optimisticUpdates) {
        await queryClient.cancelQueries({ queryKey: update.queryKey });
      }

      // Snapshot previous values for rollback
      const snapshots = optimisticUpdates.map((update) => ({
        queryKey: update.queryKey,
        previousData: queryClient.getQueryData(update.queryKey),
      }));

      // Apply optimistic updates
      for (const update of optimisticUpdates) {
        queryClient.setQueryData(update.queryKey, (old: unknown) => {
          if (old == null) return old;
          return (update.updateFn as (old: unknown) => unknown)(old);
        });
      }

      return { snapshots };
    },
    onError: (_error: TError, _variables: TVariables, context: unknown) => {
      // Rollback optimistic updates
      const ctx = context as { snapshots?: Array<{ queryKey: QueryKey; previousData: unknown }> } | undefined;
      if (ctx?.snapshots) {
        for (const snapshot of ctx.snapshots) {
          queryClient.setQueryData(snapshot.queryKey, snapshot.previousData);
        }
      }
    },
    onSettled: () => {
      // Invalidate related queries to refetch fresh data
      if (invalidateKeys?.length) {
        for (const key of invalidateKeys) {
          queryClient.invalidateQueries({ queryKey: key });
        }
      }
    },
  });
}

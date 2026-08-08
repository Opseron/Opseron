import { useState, useCallback } from "react";

export interface ConflictState {
  serverVersion: Record<string, unknown>;
  clientVersion: Record<string, unknown>;
}

export interface UseOptimisticSaveOptions<TData, TVariables> {
  /**
   * The mutation function to call (e.g. from TanStack Query's useMutation).
   * Should throw or reject on error.
   */
  mutationFn: (variables: TVariables) => Promise<TData>;
  /**
   * Called when the save succeeds.
   */
  onSuccess?: (data: TData) => void;
  /**
   * Called when a non-conflict error occurs.
   */
  onError?: (error: unknown) => void;
}

export interface UseOptimisticSaveResult<_TData, TVariables> {
  save: (variables: TVariables) => Promise<void>;
  isSaving: boolean;
  conflict: ConflictState | null;
  resolveConflict: (resolved: Record<string, unknown>) => void;
  dismissConflict: () => void;
}

/**
 * Wraps a mutation call, catches HTTP 409 conflict responses,
 * and exposes conflict state for the ConflictResolutionModal.
 *
 * Usage:
 *   const { save, isSaving, conflict, resolveConflict, dismissConflict } = useOptimisticSave({
 *     mutationFn: (data) => api.patch(`/crm/accounts/${id}`, data).then(r => r.data),
 *     onSuccess: () => queryClient.invalidateQueries(...)
 *   });
 */
export function useOptimisticSave<TData = unknown, TVariables = Record<string, unknown>>({
  mutationFn,
  onSuccess,
  onError,
}: UseOptimisticSaveOptions<TData, TVariables>): UseOptimisticSaveResult<TData, TVariables> {
  const [isSaving, setIsSaving] = useState(false);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [pendingVariables, setPendingVariables] = useState<TVariables | null>(null);

  const save = useCallback(
    async (variables: TVariables) => {
      setIsSaving(true);
      try {
        const data = await mutationFn(variables);
        onSuccess?.(data);
      } catch (error: unknown) {
        // Check if this is a 409 conflict response
        const conflictData = extractConflictData(error);
        if (conflictData) {
          setPendingVariables(variables);
          setConflict({
            serverVersion: conflictData.serverVersion,
            clientVersion: conflictData.clientVersion,
          });
        } else {
          onError?.(error);
        }
      } finally {
        setIsSaving(false);
      }
    },
    [mutationFn, onSuccess, onError]
  );

  const resolveConflict = useCallback(
    async (resolved: Record<string, unknown>) => {
      setConflict(null);
      if (!pendingVariables) return;
      // Re-save with the resolved data (merged with server's updatedAt)
      setIsSaving(true);
      try {
        const mergedVariables = { ...(pendingVariables as Record<string, unknown>), ...resolved } as TVariables;
        const data = await mutationFn(mergedVariables);
        onSuccess?.(data);
      } catch (error: unknown) {
        onError?.(error);
      } finally {
        setIsSaving(false);
        setPendingVariables(null);
      }
    },
    [mutationFn, onSuccess, onError, pendingVariables]
  );

  const dismissConflict = useCallback(() => {
    setConflict(null);
    setPendingVariables(null);
  }, []);

  return { save, isSaving, conflict, resolveConflict, dismissConflict };
}

interface ConflictResponseData {
  error: "CONFLICT";
  serverVersion: Record<string, unknown>;
  clientVersion: Record<string, unknown>;
}

function extractConflictData(error: unknown): ConflictResponseData | null {
  if (!error || typeof error !== "object") return null;

  // Axios error shape
  const axiosError = error as { response?: { status?: number; data?: unknown } };
  if (axiosError.response?.status === 409) {
    const data = axiosError.response.data as Record<string, unknown> | undefined;
    if (data && data["error"] === "CONFLICT" && data["serverVersion"] && data["clientVersion"]) {
      return data as unknown as ConflictResponseData;
    }
  }

  // Fetch-style error with status
  const fetchError = error as { status?: number; body?: unknown };
  if (fetchError.status === 409) {
    const body = fetchError.body as Record<string, unknown> | undefined;
    if (body && body["error"] === "CONFLICT" && body["serverVersion"] && body["clientVersion"]) {
      return body as unknown as ConflictResponseData;
    }
  }

  return null;
}

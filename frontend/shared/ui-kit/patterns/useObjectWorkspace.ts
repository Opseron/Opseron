import { useServiceData } from "../../hooks/useServiceData";

export interface UseObjectWorkspaceResult<T extends Record<string, unknown>> {
  data: T | undefined;
  isLoading: boolean;
  error: Error | null;
  refetch: () => void;
}

export function useObjectWorkspace<T extends Record<string, unknown> = Record<string, unknown>>(
  objectId: string | undefined,
  apiEndpoint: string,
  enabled = true,
): UseObjectWorkspaceResult<T> {
  const endpoint = objectId ? `${apiEndpoint.replace(/\/+$/, "")}/${encodeURIComponent(objectId)}` : "";
  const { data, isLoading, error, refresh } = useServiceData<T>(endpoint, { enabled: !!objectId && enabled });
  return { data, isLoading, error, refetch: refresh };
}

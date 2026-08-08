import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getToken } from "../lib/apiClient";

/**
 * Subscribes to the collab-service SSE stream for a specific entity.
 * Appends incoming `comment` and `activity` events to the React Query cache.
 * Closes the EventSource on unmount.
 *
 * Requirements: 9.1, 9.2, 9.3, 9.4
 */
export function useEntityStream(entityType: string, entityId: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!entityType || !entityId) return;

    const token = getToken();
    const tokenParam = token ? `&token=${encodeURIComponent(token)}` : "";
    const url = `/api/collaboration/stream?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}${tokenParam}`;
    const es = new EventSource(url);

    es.addEventListener("comment", (e: MessageEvent) => {
      try {
        const comment = JSON.parse(e.data);
        queryClient.setQueryData<unknown[]>(
          ["comments", entityType, entityId],
          (prev) => [...(prev ?? []), comment]
        );
      } catch {
        // ignore malformed events
      }
    });

    es.addEventListener("activity", (e: MessageEvent) => {
      try {
        const activity = JSON.parse(e.data);
        queryClient.setQueryData<unknown[]>(
          ["activity", entityType, entityId],
          (prev) => [...(prev ?? []), activity]
        );
      } catch {
        // ignore malformed events
      }
    });

    return () => {
      es.close();
    };
  }, [entityType, entityId, queryClient]);
}

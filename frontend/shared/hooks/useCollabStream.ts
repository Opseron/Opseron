import { useEffect, useRef } from "react";
import { getToken } from "../lib/apiClient";

export interface CollabStreamEvent {
  type: "presence" | "comment" | "update" | "activity" | string;
  data: unknown;
}

export interface UseCollabStreamOptions {
  /** Called for every SSE event received from the collab stream. */
  onEvent?: (event: CollabStreamEvent) => void;
  /** Whether to connect. Defaults to true. */
  enabled?: boolean;
}

/**
 * Subscribes to `GET /api/collab/stream?entityType=&entityId=` via SSE.
 *
 * Satisfies R4.8 — Collab_Service broadcasts real-time presence and comment
 * events to connected clients so the UI can display presence avatars and
 * live updates without polling.
 *
 * Usage:
 *   useCollabStream("opportunity", opportunityId, {
 *     onEvent: (e) => { if (e.type === "update") refresh(); }
 *   });
 */
export function useCollabStream(
  entityType: string,
  entityId: string,
  options: UseCollabStreamOptions = {},
): void {
  const { onEvent, enabled = true } = options;
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  });

  useEffect(() => {
    if (!enabled || !entityType || !entityId) return;

    const token = getToken();
    const params = new URLSearchParams({ entityType, entityId });
    if (token) params.set("token", token);

    const url = `/api/collab/stream?${params.toString()}`;
    const es = new EventSource(url);

    const handleMessage = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(e.data as string) as CollabStreamEvent;
        onEventRef.current?.(parsed);
      } catch {
        // ignore malformed events
      }
    };

    const eventTypes = ["presence", "comment", "update", "activity", "message"];
    for (const type of eventTypes) {
      es.addEventListener(type, handleMessage);
    }
    es.onmessage = handleMessage;

    es.onerror = () => {
      // EventSource auto-reconnects; no action needed
    };

    return () => {
      for (const type of eventTypes) {
        es.removeEventListener(type, handleMessage);
      }
      es.close();
    };
  }, [entityType, entityId, enabled]);
}

import { useEffect, useRef } from "react";

export interface CollabStreamEvent {
  type: "presence" | "comment" | "update" | string;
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

    const token =
      typeof localStorage !== "undefined"
        ? (localStorage.getItem("authToken") ?? localStorage.getItem("token") ?? "")
        : "";

    const params = new URLSearchParams({
      entityType,
      entityId,
      ...(token ? { token } : {}),
    });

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

    // Listen to named event types
    const eventTypes = ["presence", "comment", "update", "message"];
    for (const type of eventTypes) {
      es.addEventListener(type, handleMessage);
    }
    // Also listen to generic message events
    es.onmessage = handleMessage;

    es.onerror = () => {
      // EventSource will auto-reconnect; no action needed
    };

    return () => {
      for (const type of eventTypes) {
        es.removeEventListener(type, handleMessage);
      }
      es.close();
    };
  }, [entityType, entityId, enabled]);
}

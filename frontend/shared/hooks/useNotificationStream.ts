import { useEffect, useRef, useState } from "react";
import { getToken } from "../lib/apiClient";

const MIN_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 30_000;

/**
 * Subscribes to the notification-service SSE stream for the current user.
 * Increments a local unread count on each `notification` event.
 * Reconnects with exponential backoff (2s → 4s → 8s … capped at 30s) on error.
 * Closes the EventSource on unmount.
 *
 * Requirements: 8.4, 8.5, 9.5
 */
export function useNotificationStream(): { liveCount: number } {
  const [liveCount, setLiveCount] = useState(0);
  const backoffRef = useRef(MIN_BACKOFF_MS);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    let cancelled = false;

    function connect() {
      if (cancelled) return;

      const token = getToken();
      const url = token
        ? `/api/notifications/stream?token=${encodeURIComponent(token)}`
        : "/api/notifications/stream";
      const es = new EventSource(url);
      esRef.current = es;

      es.addEventListener("notification", () => {
        setLiveCount((c) => c + 1);
      });

      es.addEventListener("connected", () => {
        // reset backoff on successful connection
        backoffRef.current = MIN_BACKOFF_MS;
      });

      es.onerror = () => {
        es.close();
        esRef.current = null;
        if (cancelled) return;

        const delay = backoffRef.current;
        backoffRef.current = Math.min(backoffRef.current * 2, MAX_BACKOFF_MS);

        timerRef.current = setTimeout(() => {
          if (!cancelled) connect();
        }, delay);
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      esRef.current?.close();
      esRef.current = null;
    };
  }, []);

  return { liveCount };
}

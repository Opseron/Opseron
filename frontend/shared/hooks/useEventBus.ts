import { useEffect, useRef } from "react";
import { emit, on } from "../lib/eventBus";
import type { EventRegistry, EventHandler } from "../lib/eventBus";

export interface UseEventBusReturn {
  emit: <K extends keyof EventRegistry>(event: K, payload: EventRegistry[K]) => void;
  on: <K extends keyof EventRegistry>(event: K, handler: EventHandler<EventRegistry[K]>) => () => void;
}

export function useEventBus(): UseEventBusReturn {
  return { emit: emit as UseEventBusReturn["emit"], on: on as UseEventBusReturn["on"] };
}

export function useEvent<K extends keyof EventRegistry>(
  event: K,
  handler: EventHandler<EventRegistry[K]>,
  deps: unknown[] = [],
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const wrappedHandler: EventHandler<EventRegistry[K]> = (payload, eventName) => {
      handlerRef.current(payload, eventName);
    };
    const unsubscribe = on(event, wrappedHandler);
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, ...deps]);
}

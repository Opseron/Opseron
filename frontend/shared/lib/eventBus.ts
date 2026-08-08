/**
 * Typed global event bus with middleware, error isolation, and bridge adapters.
 * Framework-agnostic — no React dependency.
 */

// ── Types ──────────────────────────────────────────────────────────────────────

export type EventHandler<T = unknown> = (payload: T, eventName: string) => void | Promise<void>;

export interface EventBusMiddleware {
  name: string;
  intercept: <T>(event: string, payload: T, next: () => void) => void | Promise<void>;
}

export interface EventBusOptions {
  /** Enable debug logging to console */
  debug?: boolean;
  /** Error handler (default: console.error) */
  onError?: (event: string, handler: EventHandler, error: unknown) => void;
}

// ── EventBus Implementation ────────────────────────────────────────────────────

export class EventBus {
  private handlers = new Map<string, Set<EventHandler>>();
  private middleware: EventBusMiddleware[] = [];
  private options: Required<EventBusOptions>;

  constructor(options: EventBusOptions = {}) {
    this.options = {
      debug: options.debug ?? false,
      onError: options.onError ?? ((event, _handler, error) => {
        // Genuine error path: default error handler surfaces uncaught handler errors.
        // eslint-disable-next-line no-console -- library's default error reporting hook
        console.error(`[EventBus] Error in handler for "${event}":`, error);
      }),
    };
  }

  /** Register an event handler. Returns unsubscribe function. */
  on<T = unknown>(event: string, handler: EventHandler<T>): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler as EventHandler);

    if (this.options.debug) {
      // Only runs when consumer opts into EventBus debug mode (default off).
      // eslint-disable-next-line no-console -- opt-in debug logging facility
      console.debug(`[EventBus] Subscribed to "${event}" (total: ${this.handlers.get(event)!.size})`);
    }

    return () => this.off(event, handler);
  }

  /** Remove a specific handler */
  off<T = unknown>(event: string, handler: EventHandler<T>): void {
    const handlers = this.handlers.get(event);
    if (!handlers) return;
    handlers.delete(handler as EventHandler);
    if (handlers.size === 0) {
      this.handlers.delete(event);
    }
  }

  /** Emit an event, running middleware and all handlers */
  emit<T = unknown>(event: string, payload: T): void {
    if (this.options.debug) {
      // Only runs when consumer opts into EventBus debug mode (default off).
      // eslint-disable-next-line no-console -- opt-in debug logging facility
      console.debug(`[EventBus] Emit "${event}"`, payload);
    }

    // Build middleware chain
    const runHandlers = () => {
      const handlers = this.handlers.get(event);
      if (!handlers) return;

      // Also run wildcard handlers
      const wildcardHandlers = this.handlers.get("*");

      const allHandlers = [
        ...(handlers ? Array.from(handlers) : []),
        ...(wildcardHandlers ? Array.from(wildcardHandlers) : []),
      ];

      for (const handler of allHandlers) {
        try {
          void Promise.resolve(handler(payload, event));
        } catch (error) {
          this.options.onError(event, handler, error);
        }
      }
    };

    // Run through middleware pipeline
    const chain = [...this.middleware];
    const execute = (index: number): void => {
      if (index >= chain.length) {
        runHandlers();
        return;
      }
      const mw = chain[index];
      try {
        void Promise.resolve(mw.intercept(event, payload, () => execute(index + 1)));
      } catch (error) {
        this.options.onError(event, () => {}, error);
        execute(index + 1);
      }
    };

    execute(0);
  }

  /** Add middleware to the pipeline */
  use(middleware: EventBusMiddleware): () => void {
    this.middleware.push(middleware);
    return () => {
      const idx = this.middleware.indexOf(middleware);
      if (idx >= 0) this.middleware.splice(idx, 1);
    };
  }

  /** Remove all handlers, optionally for a specific event */
  clear(event?: string): void {
    if (event) {
      this.handlers.delete(event);
    } else {
      this.handlers.clear();
    }
  }

  /** Get handler count for an event */
  handlerCount(event: string): number {
    return this.handlers.get(event)?.size ?? 0;
  }

  /** List all registered event names */
  eventNames(): string[] {
    return Array.from(this.handlers.keys());
  }
}

// ── Singleton Instance ─────────────────────────────────────────────────────────

export const appEventBus = new EventBus({ debug: false });

// ── Built-in Middleware ─────────────────────────────────────────────────────────

export const loggingMiddleware: EventBusMiddleware = {
  name: "logging",
  intercept<T>(event: string, payload: T, next: () => void): void {
    // Explicitly opt-in middleware; consumers mount it when they want console logs.
    // eslint-disable-next-line no-console -- logging middleware is the requested behavior
    console.debug(`[EventBus:${event}]`, payload);
    next();
  },
};

export const metricsMiddleware: EventBusMiddleware = {
  name: "metrics",
  intercept<T>(_event: string, _payload: T, next: () => void): void {
    const start = performance.now();
    next();
    const duration = performance.now() - start;
    if (duration > 10) {
      // Slow-event instrumentation; only fires for genuinely slow handlers.
      // eslint-disable-next-line no-console -- metrics middleware reporting
      console.debug(`[EventBus] Slow event processing: ${duration.toFixed(1)}ms`);
    }
  },
};

// ── Bridge Adapter ──────────────────────────────────────────────────────────────

/**
 * Maps EventBus events to window CustomEvent for cross-bundle communication.
 * Events with an "op:" or "op-" prefix are automatically bridged.
 */
export interface BridgeAdapterConfig {
  /** Event name prefix to bridge (default: "op:") */
  prefix?: string;
  /** Target window for cross-iframe support (default: window) */
  target?: Window;
  /** If true, also bridge incoming CustomEvents to EventBus */
  bidirectional?: boolean;
}

export function createBridgeAdapter(
  eventBus: EventBus,
  config: BridgeAdapterConfig = {},
) {
  const { prefix = "op:", target = window, bidirectional = true } = config;

  // Outgoing: EventBus emit → window.dispatchEvent
  const middleware: EventBusMiddleware = {
    name: "bridge-adapter",
    intercept<T>(event: string, payload: T, next: () => void): void {
      next();
      if (event.startsWith(prefix) && typeof target !== "undefined") {
        try {
          target.dispatchEvent(new CustomEvent(event, { detail: payload }));
        } catch {
          // Cross-origin or restricted — silently ignore
        }
      }
    },
  };

  const removeMiddleware = eventBus.use(middleware);

  let cleanupIncoming: (() => void) | null = null;

  if (bidirectional) {
    // Intercept window.dispatchEvent to route bridge events to EventBus
    const origDispatch = target.dispatchEvent.bind(target);
    target.dispatchEvent = (ev: Event) => {
      if (typeof (ev as CustomEvent).detail !== "undefined" && ev.type.startsWith(prefix)) {
        eventBus.emit(ev.type, (ev as CustomEvent).detail);
      }
      return origDispatch(ev);
    };
    cleanupIncoming = () => {
      target.dispatchEvent = origDispatch;
    };
  }

  return () => {
    removeMiddleware();
    cleanupIncoming?.();
  };
}

// ── Typed Event Registry ───────────────────────────────────────────────────────

/**
 * Central event type registry.
 * Modules extend this via declaration merging:
 *
 *   declare module "@shared/lib/eventBus" {
 *     interface EventRegistry {
 *       "my-module:something-happened": { id: string; value: number };
 *     }
 *   }
 */
export interface EventRegistry {
  // Built-in platform events
  "op:command:register": { moduleId: string; commands: unknown[] };
  "op:command:unregister": { moduleId: string };
  "op:object-type:register": { moduleId: string; definition: unknown };
  "op:object-type:unregister": { moduleId: string };
  "op:search:provider-register": { id: string; label: string };
  "op:search:provider-unregister": { id: string };
  "op:ai:action-register": { moduleId: string; actions: unknown[] };
  "op:ai:action-unregister": { moduleId: string };
  "op:rel:type-register": { moduleId: string; types: unknown[] };
  "op:rel:type-unregister": { moduleId: string };
  "op:auth:changed": { userId?: string };
  [key: string]: unknown;
}

/* eslint-disable no-redeclare */
/** Typed emit — infers payload type from event name */
export function emit<K extends keyof EventRegistry>(event: K, payload: EventRegistry[K]): void;
export function emit(event: string, payload: unknown): void {
  appEventBus.emit(event, payload);
}

/** Typed subscribe — infers payload type from event name */
export function on<K extends keyof EventRegistry>(
  event: K,
  handler: EventHandler<EventRegistry[K]>,
): () => void;
export function on(event: string, handler: EventHandler): () => void {
  return appEventBus.on(event, handler);
}

/** Typed unsubscribe */
export function off<K extends keyof EventRegistry>(
  event: K,
  handler: EventHandler<EventRegistry[K]>,
): void;
export function off(event: string, handler: EventHandler): void {
  return appEventBus.off(event, handler);
}
/* eslint-enable no-redeclare */

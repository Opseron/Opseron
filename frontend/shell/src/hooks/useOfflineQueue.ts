/**
 * useOfflineQueue
 *
 * Manages a persistent queue of offline actions in IndexedDB.
 * Provides { enqueue(action), flush(), getQueue(), clearQueue() }
 *
 * The service worker sends QUEUE_MUTATION messages when a fetch fails offline.
 * This hook listens for those messages, stores them in IndexedDB, and replays
 * them on reconnect via POST /launcher/offline-sync.
 */
import { useEffect, useRef, useCallback, useState } from "react";
import { useOnlineStatus } from "./useOfflineCache";

const DB_NAME = "opseron-offline";
const QUEUE_STORE = "action-queue";
const DB_VERSION = 2; // bump to add action-queue store

export interface QueuedAction {
  id: string;
  type: string;
  entity: string;
  entityId?: string;
  payload?: Record<string, unknown>;
  queuedAt: string; // ISO timestamp
}

/** Legacy mutation shape from the service worker */
export interface QueuedMutation {
  id: number;
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
  timestamp: string;
}

// ── IndexedDB helpers ─────────────────────────────────────────────────────────

function openQueueDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("api-cache")) {
        db.createObjectStore("api-cache", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll(): Promise<QueuedAction[]> {
  try {
    const db = await openQueueDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, "readonly");
      const req = tx.objectStore(QUEUE_STORE).getAll();
      req.onsuccess = () => resolve((req.result as QueuedAction[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function idbPut(action: QueuedAction): Promise<void> {
  try {
    const db = await openQueueDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, "readwrite");
      const req = tx.objectStore(QUEUE_STORE).put(action);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // IndexedDB unavailable
  }
}

async function idbDelete(id: string): Promise<void> {
  try {
    const db = await openQueueDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, "readwrite");
      const req = tx.objectStore(QUEUE_STORE).delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // IndexedDB unavailable
  }
}

async function idbClear(): Promise<void> {
  try {
    const db = await openQueueDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, "readwrite");
      const req = tx.objectStore(QUEUE_STORE).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // IndexedDB unavailable
  }
}

// ── useOfflineQueue hook ──────────────────────────────────────────────────────

/**
 * Hook that:
 * 1. Provides enqueue/flush/getQueue/clearQueue for offline actions
 * 2. Listens for QUEUE_MUTATION messages from the service worker
 * 3. Auto-flushes via POST /launcher/offline-sync when network is restored
 * 4. Optionally calls onSyncComplete when all queued actions are synced
 */
export function useOfflineQueue(options?: {
  onSyncComplete?: (count: number) => void;
  onSyncError?: (failed: QueuedAction[]) => void;
}): {
  queueLength: number;
  flushNow: () => Promise<void>;
  enqueue: (action: Omit<QueuedAction, "id" | "queuedAt">) => Promise<void>;
  getQueue: () => Promise<QueuedAction[]>;
  clearQueue: () => Promise<void>;
} {
  const isOnline = useOnlineStatus();
  const isFlushing = useRef(false);
  const [queueLength, setQueueLength] = useState(0);
  const flushRef = useRef<() => Promise<void>>(async () => { /* initialized below */ });

  // Initialize queue length from IndexedDB
  useEffect(() => {
    idbGetAll().then((q) => setQueueLength(q.length)).catch(() => {});
  }, []);

  const enqueue = useCallback(async (action: Omit<QueuedAction, "id" | "queuedAt">): Promise<void> => {
    const entry: QueuedAction = {
      ...action,
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      queuedAt: new Date().toISOString(),
    };
    await idbPut(entry);
    const queue = await idbGetAll();
    setQueueLength(queue.length);
  }, []);

  const getQueue = useCallback(async (): Promise<QueuedAction[]> => {
    return idbGetAll();
  }, []);

  const clearQueue = useCallback(async (): Promise<void> => {
    await idbClear();
    setQueueLength(0);
  }, []);

  const flush = useCallback(async (): Promise<void> => {
    if (isFlushing.current) return;
    const queue = await idbGetAll();
    if (queue.length === 0) return;

    isFlushing.current = true;

    try {
      const res = await fetch("/api/launcher/offline-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actions: queue }),
      });

      if (res.ok) {
        const result = await res.json() as { processed: number; conflicts: Array<{ actionId: string }> };
        const conflictIds = new Set(result.conflicts.map((c) => c.actionId));

        // Remove successfully processed actions
        for (const action of queue) {
          if (!conflictIds.has(action.id)) {
            await idbDelete(action.id);
          }
        }

        const remaining = await idbGetAll();
        setQueueLength(remaining.length);

        if (result.processed > 0) {
          options?.onSyncComplete?.(result.processed);
        }
        if (result.conflicts.length > 0) {
          const conflictedActions = queue.filter((a) => conflictIds.has(a.id));
          options?.onSyncError?.(conflictedActions);
        }
      }
    } catch {
      // Network still unavailable — keep queue intact
    } finally {
      isFlushing.current = false;
    }

    // Register background sync if available
    if ("serviceWorker" in navigator && "SyncManager" in window) {
      try {
        const reg = await navigator.serviceWorker.ready;
        await (reg as ServiceWorkerRegistration & { sync: { register(tag: string): Promise<void> } }).sync.register("flush-offline-queue");
      } catch { /* sync not supported */ }
    }
  }, [options]);

  // Keep ref in sync
  useEffect(() => {
    flushRef.current = flush;
  });

  // Listen for messages from the service worker
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    const handler = (event: MessageEvent) => {
      if (event.data?.type === "QUEUE_MUTATION") {
        // Convert SW mutation to a QueuedAction
        const mutation = event.data.payload as QueuedMutation;
        const urlPath = new URL(mutation.url, window.location.origin).pathname;
        const segments = urlPath.replace(/^\/api\//, "").split("/");
        const entity = segments[0] ?? "unknown";
        const entityId = segments[1];

        let payload: Record<string, unknown> | undefined;
        try {
          payload = mutation.body ? JSON.parse(mutation.body) as Record<string, unknown> : undefined;
        } catch {
          payload = undefined;
        }

        const action: QueuedAction = {
          id: String(mutation.id),
          type: mutation.method.toLowerCase() === "post" ? "create"
              : mutation.method.toLowerCase() === "put"  ? "update"
              : mutation.method.toLowerCase() === "patch" ? "patch"
              : mutation.method.toLowerCase() === "delete" ? "delete"
              : "create",
          entity,
          entityId,
          payload,
          queuedAt: mutation.timestamp,
        };

        idbPut(action).then(() => {
          idbGetAll().then((q) => setQueueLength(q.length)).catch(() => {});
        }).catch(() => {});
      }

      if (event.data?.type === "FLUSH_OFFLINE_QUEUE") {
        flushRef.current();
      }
    };

    navigator.serviceWorker.addEventListener("message", handler);
    return () => navigator.serviceWorker.removeEventListener("message", handler);
  }, []);

  // Auto-flush when coming back online
  useEffect(() => {
    if (isOnline) {
      Promise.resolve().then(() => flushRef.current());
    }
  }, [isOnline]);

  return {
    queueLength,
    flushNow: flush,
    enqueue,
    getQueue,
    clearQueue,
  };
}

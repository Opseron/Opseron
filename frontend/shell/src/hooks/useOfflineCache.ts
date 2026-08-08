/**
 * useOfflineCache
 *
 * Caches API responses in IndexedDB with a 72-hour TTL.
 * Returns { get(key), set(key, data), isExpired(key) }
 *
 * Also exposes:
 *  - cacheRecord(url, data) — tells the SW to cache a record
 *  - useOnlineStatus() — reactive online/offline state
 *  - useRecordCache(apiUrl, data, enabled) — auto-caches on load
 *  - useOfflineBanner() — helper for offline banner state
 */
import { useEffect, useState, useCallback } from "react";

const DB_NAME = "opseron-offline";
const STORE_NAME = "api-cache";
const DB_VERSION = 1;
const TTL_MS = 72 * 60 * 60 * 1000; // 72 hours

interface CacheEntry {
  key: string;
  data: unknown;
  cachedAt: number; // epoch ms
}

// ── IndexedDB helpers ─────────────────────────────────────────────────────────

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key: string): Promise<CacheEntry | undefined> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as CacheEntry | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

async function idbSet(key: string, data: unknown): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const entry: CacheEntry = { key, data, cachedAt: Date.now() };
      const req = tx.objectStore(STORE_NAME).put(entry);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // IndexedDB unavailable — silently ignore
  }
}

// ── useOfflineCache hook ──────────────────────────────────────────────────────

/**
 * Hook that provides IndexedDB-backed cache with 72-hour TTL.
 * Returns { get, set, isExpired }
 */
export function useOfflineCache() {
  const get = useCallback(async (key: string): Promise<unknown | undefined> => {
    const entry = await idbGet(key);
    if (!entry) return undefined;
    if (Date.now() - entry.cachedAt > TTL_MS) return undefined; // expired
    return entry.data;
  }, []);

  const set = useCallback(async (key: string, data: unknown): Promise<void> => {
    await idbSet(key, data);
  }, []);

  const isExpired = useCallback(async (key: string): Promise<boolean> => {
    const entry = await idbGet(key);
    if (!entry) return true;
    return Date.now() - entry.cachedAt > TTL_MS;
  }, []);

  return { get, set, isExpired };
}

// ── SW cache helper ───────────────────────────────────────────────────────────

/** Tell the SW to cache a specific API URL + data payload */
export function cacheRecord(url: string, data: unknown): void {
  if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return;
  navigator.serviceWorker.controller.postMessage({
    type: "CACHE_RECORD",
    payload: { url, data },
  });
}

// ── useOnlineStatus ───────────────────────────────────────────────────────────

/** Hook: returns current online/offline status */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const onOnline  = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online",  onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online",  onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  return online;
}

// ── useRecordCache ────────────────────────────────────────────────────────────

/**
 * Hook: cache a record when it is loaded.
 *
 * @param apiUrl  - The API URL that was fetched (e.g. "/api/leads/123")
 * @param data    - The fetched data to cache
 * @param enabled - Only cache when truthy (e.g. when data is loaded)
 */
export function useRecordCache(
  apiUrl: string | null,
  data: unknown,
  enabled = true
): void {
  useEffect(() => {
    if (!enabled || !apiUrl || data == null) return;
    // Cache in IndexedDB
    idbSet(apiUrl, data).catch(() => {});
    // Also tell the SW to cache it
    cacheRecord(apiUrl, data);
  }, [apiUrl, data, enabled]);
}

// ── useOfflineBanner helper ───────────────────────────────────────────────────

/**
 * Returns whether to show an offline banner.
 */
export function useOfflineBanner(): { isOffline: boolean; dismissed: boolean; dismiss: () => void } {
  const isOffline = !useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);

  // Reset dismissed state when coming back online
  useEffect(() => {
    if (!isOffline) Promise.resolve().then(() => setDismissed(false));
  }, [isOffline]);

  return { isOffline, dismissed, dismiss: () => setDismissed(true) };
}

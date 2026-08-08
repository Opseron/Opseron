import { useEffect, useCallback } from "react";

const SESSION_PREFIX = "op:session:";

/**
 * Persist and restore scroll positions per module in sessionStorage.
 */
export function useSessionScroll(moduleId: string, containerRef: React.RefObject<HTMLElement | null>) {
  const key = `${SESSION_PREFIX}scroll:${moduleId}`;

  // Restore on mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) el.scrollTop = parseInt(saved, 10);
    } catch { /* sessionStorage unavailable */ }
  }, [key, containerRef]);

  // Save on unmount
  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (!el) return;
      try { sessionStorage.setItem(key, String(el.scrollTop)); }
      catch { /* silent */ }
    };
  }, [key, containerRef]);
}

/**
 * Persist and restore draft form state per module in sessionStorage.
 */
export function useSessionDraft<T extends Record<string, unknown>>(
  moduleId: string,
  formId: string,
): {
  saveDraft: (data: T) => void;
  loadDraft: () => T | null;
  clearDraft: () => void;
} {
  const key = `${SESSION_PREFIX}draft:${moduleId}:${formId}`;

  const saveDraft = useCallback(
    (data: T) => {
      try { sessionStorage.setItem(key, JSON.stringify(data)); }
      catch { /* silent */ }
    },
    [key],
  );

  const loadDraft = useCallback((): T | null => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch { return null; }
  }, [key]);

  const clearDraft = useCallback(() => {
    try { sessionStorage.removeItem(key); }
    catch { /* silent */ }
  }, [key]);

  return { saveDraft, loadDraft, clearDraft };
}

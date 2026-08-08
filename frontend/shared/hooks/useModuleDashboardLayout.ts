/**
 * useModuleDashboardLayout
 *
 * Manages which widgets are visible on a module dashboard.
 * Persists to /api/auth/dashboard/layout?module={module} — same endpoint
 * the home Dashboard uses, just scoped by module query param.
 *
 * Returns:
 *  - visibleWidgetIds: Set<string>  — which widget IDs are currently shown
 *  - isLoaded: boolean              — true once layout has been fetched
 *  - showWidget / hideWidget        — toggle individual widgets
 *  - resetLayout                    — restore module defaults
 */
import { useState, useEffect, useCallback, useRef } from "react";
import api from "@shared/lib/apiClient";

interface SavedLayout {
  widgetId: string;
  hidden?: boolean;
}

export function useModuleDashboardLayout(
  module: string,
  defaultWidgetIds: string[]
) {
  const [visibleIds, setVisibleIds] = useState<Set<string>>(
    new Set(defaultWidgetIds)
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Load saved layout ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!module) return;
    api
      .get<{ layout: SavedLayout[] }>(`/api/auth/dashboard/layout?module=${module}`)
      .then((res) => {
        const saved: SavedLayout[] = res.data?.layout ?? [];
        if (saved.length > 0) {
          const visible = new Set(
            saved.filter((l) => !l.hidden).map((l) => l.widgetId)
          );
          // Always include defaults that aren't explicitly hidden
          defaultWidgetIds.forEach((id) => {
            const entry = saved.find((l) => l.widgetId === id);
            if (!entry || !entry.hidden) visible.add(id);
          });
          setVisibleIds(visible);
        }
      })
      .catch(() => {
        // Network error — use defaults silently
      })
      .finally(() => setIsLoaded(true));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module]);

  // ── Debounced persist ──────────────────────────────────────────────────────
  const persist = useCallback(
    (ids: Set<string>) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        const layout = [...ids].map((widgetId) => ({ widgetId, hidden: false }));
        api
          .put(`/api/auth/dashboard/layout?module=${module}`, { layout })
          .catch(() => {});
      }, 600);
    },
    [module]
  );

  // ── Show / hide ────────────────────────────────────────────────────────────
  const showWidget = useCallback(
    (widgetId: string) => {
      setVisibleIds((prev) => {
        const next = new Set(prev);
        next.add(widgetId);
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const hideWidget = useCallback(
    (widgetId: string) => {
      setVisibleIds((prev) => {
        const next = new Set(prev);
        next.delete(widgetId);
        persist(next);
        return next;
      });
    },
    [persist]
  );

  // ── Reset to defaults ──────────────────────────────────────────────────────
  const resetLayout = useCallback(() => {
    const defaults = new Set(defaultWidgetIds);
    setVisibleIds(defaults);
    persist(defaults);
  }, [defaultWidgetIds, persist]);

  return { visibleIds, isLoaded, showWidget, hideWidget, resetLayout };
}

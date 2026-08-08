import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from "react";
import {
  loadWorkspaceState,
  saveWorkspaceState,
  clearWorkspaceState,
} from "../lib/workspaceStorage";
import type { PersistedWorkspaceState } from "../lib/workspaceStorage";
import { getBaseDomain } from "../lib/domain";

export type { PersistedWorkspaceState };

export type RecentItem = { type: string; id: string; label: string; timestamp: number };

interface WorkspacePersistenceValue {
  /** Get last active module for a subdomain */
  getLastModule: (subdomain: string) => string | undefined;
  /** Set last active module for a subdomain */
  setLastModule: (subdomain: string, moduleId: string) => void;
  /** Sidebar collapsed state */
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  /** Per-view active tab */
  getActiveTab: (viewKey: string) => string | undefined;
  setActiveTab: (viewKey: string, tabId: string) => void;
  /** Recently viewed items for a module */
  getRecentItems: (moduleId: string) => RecentItem[];
  addRecentItem: (moduleId: string, item: { type: string; id: string; label: string }) => void;
  clearRecentItems: (moduleId: string) => void;
  /** Full reset */
  clearAll: () => void;
}

const WorkspacePersistenceContext = createContext<WorkspacePersistenceValue | null>(null);

function deriveSubdomain(): string {
  try {
    const hostname = window.location.hostname;
    const base = getBaseDomain();
    if (hostname === base || hostname === "localhost" || hostname === "127.0.0.1") return "default";
    const parts = hostname.replace(`.${base}`, "").split(".");
    return parts[0] || "default";
  } catch {
    return "default";
  }
}

export function WorkspacePersistenceProvider({
  children,
  subdomain: subdomainProp,
}: {
  children: React.ReactNode;
  subdomain?: string;
}) {
  const resolvedSubdomain = subdomainProp ?? deriveSubdomain();
  const [state, setState] = useState<PersistedWorkspaceState>(() => {
    const loaded = loadWorkspaceState(resolvedSubdomain);
    // Branch state is owned by BranchContext via the "activeBranchId" localStorage
    // key — never restore a stale branchId from a workspace snapshot.
    try {
      loaded.activeBranchId = localStorage.getItem("activeBranchId");
    } catch { /* storage unavailable — leave snapshot value */ }
    return loaded;
  });
  const subdomainRef = useRef(resolvedSubdomain);

  // Sync when subdomain changes
  useEffect(() => {
    if (subdomainRef.current !== resolvedSubdomain) {
      subdomainRef.current = resolvedSubdomain;
      const loaded = loadWorkspaceState(resolvedSubdomain);
      try {
        loaded.activeBranchId = localStorage.getItem("activeBranchId");
      } catch { /* storage unavailable */ }
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState(loaded);
    }
  }, [resolvedSubdomain]);

  // Persist on every state change with debounce
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      try {
        // Branch state lives under the "activeBranchId" localStorage key (BranchContext
        // owns it) — mirror it into the snapshot so it never drifts from the real value.
        const branchId = localStorage.getItem("activeBranchId");
        saveWorkspaceState({ ...state, activeBranchId: branchId }, resolvedSubdomain);
      } catch { /* storage unavailable */ }
    }, 300);
    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    };
  }, [state, resolvedSubdomain]);

  const getLastModule = useCallback(
    (targetSubdomain: string): string | undefined => {
      const s = targetSubdomain === resolvedSubdomain ? state : loadWorkspaceState(targetSubdomain);
      return s.activeModuleBySubdomain[targetSubdomain];
    },
    [state, resolvedSubdomain],
  );

  const setLastModule = useCallback((targetSubdomain: string, moduleId: string) => {
    setState((prev) => ({
      ...prev,
      activeModuleBySubdomain: { ...prev.activeModuleBySubdomain, [targetSubdomain]: moduleId },
    }));
  }, []);

  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    setState((prev) => ({ ...prev, sidebarCollapsed: collapsed }));
  }, []);

  const getActiveTab = useCallback(
    (viewKey: string): string | undefined => state.activeTabs[viewKey],
    [state.activeTabs],
  );

  const setActiveTab = useCallback((viewKey: string, tabId: string) => {
    setState((prev) => ({
      ...prev,
      activeTabs: { ...prev.activeTabs, [viewKey]: tabId },
    }));
  }, []);

  const getRecentItems = useCallback(
    (moduleId: string): RecentItem[] => state.recentItems[moduleId] ?? [],
    [state.recentItems],
  );

  const addRecentItem = useCallback(
    (moduleId: string, item: { type: string; id: string; label: string }) => {
      setState((prev) => {
        const items = prev.recentItems[moduleId] ?? [];
        const deduped = items.filter((r) => !(r.type === item.type && r.id === item.id));
        return {
          ...prev,
          recentItems: {
            ...prev.recentItems,
            [moduleId]: [{ ...item, timestamp: Date.now() }, ...deduped].slice(0, 20),
          },
        };
      });
    },
    [],
  );

  const clearRecentItems = useCallback((moduleId: string) => {
    setState((prev) => ({
      ...prev,
      recentItems: { ...prev.recentItems, [moduleId]: [] },
    }));
  }, []);

  const clearAll = useCallback(() => {
    clearWorkspaceState(resolvedSubdomain);
    setState(loadWorkspaceState(resolvedSubdomain));
  }, [resolvedSubdomain]);

  const value = useMemo<WorkspacePersistenceValue>(
    () => ({
      getLastModule,
      setLastModule,
      sidebarCollapsed: state.sidebarCollapsed,
      setSidebarCollapsed,
      getActiveTab,
      setActiveTab,
      getRecentItems,
      addRecentItem,
      clearRecentItems,
      clearAll,
    }),
    [state, getLastModule, setLastModule, setSidebarCollapsed, getActiveTab, setActiveTab, getRecentItems, addRecentItem, clearRecentItems, clearAll],
  );

  return (
    <WorkspacePersistenceContext.Provider value={value}>
      {children}
    </WorkspacePersistenceContext.Provider>
  );
}

export function useWorkspacePersistence(): WorkspacePersistenceValue {
  const ctx = useContext(WorkspacePersistenceContext);
  if (!ctx) throw new Error("useWorkspacePersistence must be used within WorkspacePersistenceProvider");
  return ctx;
}

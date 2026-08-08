import React, { createContext, useContext, useState, useCallback, useMemo, useEffect, useRef } from "react";

const STORAGE_KEY = "op:sidebar:quick-actions";

export interface QuickAction {
  id: string;
  label: string;
  icon: string;
  route: string;
  moduleId: string;
}

export interface PluginEntry {
  id: string;
  name: string;
  iconUrl?: string | null;
  entryPoint?: string;
  pluginType?: string;
  moduleId: string;
}

interface QuickActionsValue {
  quickActions: QuickAction[];
  plugins: PluginEntry[];
  addQuickAction: (action: Omit<QuickAction, "id">) => void;
  updateQuickAction: (id: string, action: Partial<Omit<QuickAction, "id">>) => void;
  removeQuickAction: (id: string) => void;
  setPlugins: (plugins: PluginEntry[]) => void;
}

const QuickActionsContext = createContext<QuickActionsValue | null>(null);

function loadQuickActions(): QuickAction[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveQuickActions(actions: QuickAction[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(actions));
  } catch { /* storage unavailable */ }
}

export function QuickActionsProvider({ children }: { children: React.ReactNode }) {
  const [quickActions, setQuickActions] = useState<QuickAction[]>(loadQuickActions);
  const [plugins, setPlugins] = useState<PluginEntry[]>([]);
  const registeredRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    saveQuickActions(quickActions);
  }, [quickActions]);

  // Listen for module quick-action registration events from micro-frontends
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ moduleId: string; actions: Array<Omit<QuickAction, "id">> }>).detail;
      if (!detail?.moduleId || !Array.isArray(detail?.actions)) return;
      const key = `module:${detail.moduleId}`;
      if (registeredRef.current.has(key)) return;
      registeredRef.current.add(key);
      setQuickActions((prev) => {
        const existing = prev.filter((a) => a.moduleId !== detail.moduleId);
        const newActions = detail.actions.map((action) => ({
          ...action,
          id: `qa:${detail.moduleId}:${action.label?.toLowerCase().replace(/\s+/g, "-")}`,
        }));
        return [...existing, ...newActions];
      });
    };
    window.addEventListener("op:quick-actions:register", handler);
    return () => window.removeEventListener("op:quick-actions:register", handler);
  }, []);

  const addQuickAction = useCallback((action: Omit<QuickAction, "id">) => {
    const id = `qa:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    setQuickActions((prev) => [...prev, { ...action, id }]);
  }, []);

  const updateQuickAction = useCallback((id: string, patch: Partial<Omit<QuickAction, "id">>) => {
    setQuickActions((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    );
  }, []);

  const removeQuickAction = useCallback((id: string) => {
    setQuickActions((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const value = useMemo(
    () => ({ quickActions, plugins, addQuickAction, updateQuickAction, removeQuickAction, setPlugins }),
    [quickActions, plugins, addQuickAction, updateQuickAction, removeQuickAction],
  );

  return <QuickActionsContext.Provider value={value}>{children}</QuickActionsContext.Provider>;
}

export function useQuickActions(): QuickActionsValue {
  const ctx = useContext(QuickActionsContext);
  if (!ctx) throw new Error("useQuickActions must be used within QuickActionsProvider");
  return ctx;
}

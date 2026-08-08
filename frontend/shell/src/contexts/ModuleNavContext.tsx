import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import type { ModuleNavRegistration, ModuleNavContextValue } from "../types/nav";
import {
  MODULE_NAV_CLEAR,
  MODULE_NAV_REGISTER,
  type ModuleNavBridgePayload } from "@shared/lib/moduleNavBridge";

const ModuleNavContext = createContext<ModuleNavContextValue>({
  register: () => {},
  unregister: () => {},
  current: null });

function deriveLayout(nav: ModuleNavRegistration): "tabs" | "sidebar" {
  if (nav.layout) return nav.layout;
  return nav.items.length <= 6 ? "tabs" : "sidebar";
}

export function ModuleNavProvider({ children }: { children: React.ReactNode }) {
  const [current, setCurrent] = useState<ModuleNavRegistration | null>(null);

  const register = useCallback((nav: ModuleNavRegistration) => {
    setCurrent({ ...nav, layout: deriveLayout(nav) });
  }, []);

  const unregister = useCallback((moduleId: string) => {
    setCurrent((prev) => (prev?.moduleId === moduleId ? null : prev));
  }, []);

  useEffect(() => {
    const onRegister = (ev: Event) => {
      const e = ev as CustomEvent<ModuleNavBridgePayload>;
      const d = e.detail;
      if (!d?.moduleId || !Array.isArray(d.items)) return;
      register({
        moduleId: d.moduleId,
        items: d.items,
        layout: d.layout });
    };
    const onClear = (ev: Event) => {
      const id = (ev as CustomEvent<{ moduleId: string }>).detail?.moduleId;
      if (id) unregister(id);
    };
    window.addEventListener(MODULE_NAV_REGISTER, onRegister);
    window.addEventListener(MODULE_NAV_CLEAR, onClear);
    return () => {
      window.removeEventListener(MODULE_NAV_REGISTER, onRegister);
      window.removeEventListener(MODULE_NAV_CLEAR, onClear);
    };
  }, [register, unregister]);

  return (
    <ModuleNavContext.Provider value={{ register, unregister, current }}>
      {children}
    </ModuleNavContext.Provider>
  );
}

export function useModuleNav(): ModuleNavContextValue {
  return useContext(ModuleNavContext);
}

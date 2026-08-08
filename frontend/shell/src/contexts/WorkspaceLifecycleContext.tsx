import React, { createContext, useContext, useEffect, useState, useRef, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { MODULE_LIFECYCLE_REGISTER, MODULE_LIFECYCLE_UNREGISTER } from "@shared/lib/moduleLifecycleBridge";
import type { ModuleLifecycleHandler } from "@shared/lib/moduleLifecycleBridge";

interface WorkspaceLifecycleValue {
  activeModuleId: string | null;
  previousModuleId: string | null;
}

const WorkspaceLifecycleContext = createContext<WorkspaceLifecycleValue>({
  activeModuleId: null,
  previousModuleId: null,
});

export function WorkspaceLifecycleProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const [handlers] = useState(() => new Map<string, ModuleLifecycleHandler>());
  const activeRef = useRef<string | null>(null);

  // Extract module ID from pathname (e.g., "/crm/accounts" → "crm")
  const currentModule = useMemo(() => {
    const segments = location.pathname.split("/").filter(Boolean);
    return segments.length > 0 ? segments[0] : null;
  }, [location.pathname]);

  // Track active/previous module with the render-adjust pattern so the context
  // value stays in sync with the lifecycle bookkeeping (no ref reads during render)
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null);
  const [previousModuleId, setPreviousModuleId] = useState<string | null>(null);
  if (currentModule !== activeModuleId) {
    setActiveModuleId(currentModule);
    setPreviousModuleId(activeModuleId);
  }

  // Fire lifecycle hooks on module transition
  useEffect(() => {
    const prev = activeRef.current;
    const next = currentModule;

    if (prev !== next) {
      // Fire onWorkspaceLeave for the outgoing module
      if (prev) {
        const prevHandler = handlers.get(prev);
        prevHandler?.onWorkspaceLeave?.();
      }

      // Fire onWorkspaceEnter for the incoming module
      if (next) {
        const nextHandler = handlers.get(next);
        nextHandler?.onWorkspaceEnter?.();
      }

      activeRef.current = next;
    } else if (next) {
      // Same module — fire onWorkspaceFocus (navigation within module)
      const handler = handlers.get(next);
      handler?.onWorkspaceFocus?.();
    }
  }, [currentModule, handlers]);

  // Listen for lifecycle registrations from modules
  useEffect(() => {
    const onRegister = (ev: Event) => {
      const detail = (ev as CustomEvent<{ moduleId: string; handler: ModuleLifecycleHandler }>).detail;
      handlers.set(detail.moduleId, detail.handler);
    };
    const onUnregister = (ev: Event) => {
      const { moduleId } = (ev as CustomEvent<{ moduleId: string }>).detail;
      handlers.delete(moduleId);
    };
    window.addEventListener(MODULE_LIFECYCLE_REGISTER, onRegister);
    window.addEventListener(MODULE_LIFECYCLE_UNREGISTER, onUnregister);
    return () => {
      window.removeEventListener(MODULE_LIFECYCLE_REGISTER, onRegister);
      window.removeEventListener(MODULE_LIFECYCLE_UNREGISTER, onUnregister);
    };
  }, [handlers]);

  const value = useMemo(
    () => ({ activeModuleId: currentModule, previousModuleId }),
    [currentModule, previousModuleId],
  );

  return <WorkspaceLifecycleContext.Provider value={value}>{children}</WorkspaceLifecycleContext.Provider>;
}

export function useWorkspaceLifecycle(): WorkspaceLifecycleValue {
  return useContext(WorkspaceLifecycleContext);
}

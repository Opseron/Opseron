import { useEffect, useRef } from "react";
import type { ModuleLifecycleHandler } from "../lib/moduleLifecycleBridge";
import { emitModuleLifecycleRegister, emitModuleLifecycleUnregister } from "../lib/moduleLifecycleBridge";

/**
 * Register module lifecycle hooks (enter/leave/focus).
 * Call from a module's root component (or useWorkspaceInit).
 */
export function useWorkspaceLifecycle(
  moduleId: string,
  hooks: ModuleLifecycleHandler,
) {
  const hooksRef = useRef(hooks);

  useEffect(() => {
    hooksRef.current = hooks;
  }, [hooks]);

  useEffect(() => {
    const handler: ModuleLifecycleHandler = {
      moduleId,
      onWorkspaceEnter: () => hooksRef.current.onWorkspaceEnter?.(),
      onWorkspaceLeave: () => hooksRef.current.onWorkspaceLeave?.(),
      onWorkspaceFocus: () => hooksRef.current.onWorkspaceFocus?.(),
    };
    emitModuleLifecycleRegister({ moduleId, handler });
    return () => emitModuleLifecycleUnregister(moduleId);
  }, [moduleId]);
}

import { useEffect } from "react";
import {
  emitModuleNavClear,
  emitModuleNavRegistration,
  type ModuleNavBridgeItem,
} from "../lib/moduleNavBridge";

/**
 * Registers module sub-nav (tabs/sidebar) with the shell while mounted.
 * Pass a stable `items` array (module-level constant or useMemo) to avoid thrashing.
 */
export function useRegisterModuleNav(
  moduleId: string,
  items: ModuleNavBridgeItem[],
  layout?: "tabs" | "sidebar"
): void {
  useEffect(() => {
    emitModuleNavRegistration({ moduleId, items, layout });
    return () => emitModuleNavClear(moduleId);
  }, [moduleId, layout, items]);
}

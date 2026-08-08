import React, { createContext, useContext, useEffect, useState, useMemo } from "react";
import type { RegisteredTab } from "../lib/tabRegistryBridge";
import { OBJECT_TAB_REGISTER, OBJECT_TAB_UNREGISTER } from "../lib/tabRegistryBridge";
import type { ObjectTab } from "../lib/objectTypeBridge";
import { usePermissions } from "../hooks/usePermissions";

interface TabRegistryValue {
  registeredTabs: RegisteredTab[];
}

const TabRegistryContext = createContext<TabRegistryValue>({ registeredTabs: [] });

export function TabRegistryProvider({ children }: { children: React.ReactNode }) {
  const [registeredTabs, setRegisteredTabs] = useState<RegisteredTab[]>([]);

  useEffect(() => {
    const onRegister = (ev: Event) => {
      const detail = (ev as CustomEvent<{ moduleId: string; tabs: RegisteredTab[] }>).detail;
      setRegisteredTabs((prev) => {
        const map = new Map(prev.map((t) => [t.id, t]));
        for (const tab of detail.tabs) {
          map.set(tab.id, { ...tab, moduleId: detail.moduleId });
        }
        return Array.from(map.values());
      });
    };
    const onUnregister = (ev: Event) => {
      const { moduleId } = (ev as CustomEvent<{ moduleId: string }>).detail;
      setRegisteredTabs((prev) => prev.filter((t) => t.moduleId !== moduleId));
    };
    window.addEventListener(OBJECT_TAB_REGISTER, onRegister);
    window.addEventListener(OBJECT_TAB_UNREGISTER, onUnregister);
    return () => {
      window.removeEventListener(OBJECT_TAB_REGISTER, onRegister);
      window.removeEventListener(OBJECT_TAB_UNREGISTER, onUnregister);
    };
  }, []);

  const value = useMemo(() => ({ registeredTabs }), [registeredTabs]);
  return <TabRegistryContext.Provider value={value}>{children}</TabRegistryContext.Provider>;
}

export function useTabRegistry() {
  return useContext(TabRegistryContext);
}

export interface UseObjectTabsOptions {
  /** Object type being viewed */
  objectType?: string;
  /** Module ID */
  moduleId?: string;
  /** Tabs from the object type definition */
  defaultTabs?: ObjectTab[];
}

export interface ResolvedTab extends ObjectTab {
  /** True if contributed by a plugin/registry */
  isPlugin?: boolean;
  render?: () => React.ReactNode;
}

/**
 * Merges default object tabs with registered plugin tabs, filtered by permission.
 */
export function useObjectTabs({ objectType, moduleId, defaultTabs = [] }: UseObjectTabsOptions): ResolvedTab[] {
  const { registeredTabs } = useTabRegistry();
  const { can } = usePermissions();

  return useMemo(() => {
    const result: ResolvedTab[] = defaultTabs.map((t) => ({ ...t }));

    for (const rt of registeredTabs) {
      if (rt.requiredPermission && !can(rt.requiredPermission)) continue;
      if (rt.moduleId && rt.moduleId !== moduleId) continue;
      if (rt.objectTypes && rt.objectTypes.length > 0 && !rt.objectTypes.includes(objectType ?? "")) continue;

      // Check for duplicate IDs — registered tabs override defaults
      const existingIdx = result.findIndex((t) => t.id === rt.id);
      const resolved: ResolvedTab = {
        id: rt.id,
        label: rt.label,
        route: `#${rt.id}`,
        icon: rt.icon,
        isPlugin: true,
        render: rt.render as () => React.ReactNode,
      };

      if (existingIdx >= 0) {
        result[existingIdx] = { ...result[existingIdx], ...resolved };
      } else {
        result.push(resolved);
      }
    }

    return result;
  }, [defaultTabs, registeredTabs, objectType, moduleId, can]);
}

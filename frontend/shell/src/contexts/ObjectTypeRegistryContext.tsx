import React, { createContext, useContext, useState, useCallback, useEffect, useMemo } from "react";
import {
  OBJECT_TYPE_REGISTER,
  OBJECT_TYPE_UNREGISTER,
  type ObjectTypeDefinition,
  type ObjectTypeBridgePayload,
} from "@shared/lib/objectTypeBridge";

interface ObjectTypeRegistryContextValue {
  getObjectType: (type: string) => ObjectTypeDefinition | undefined;
  getAllObjectTypes: () => ObjectTypeDefinition[];
  getByModule: (moduleId: string) => ObjectTypeDefinition[];
}

const ObjectTypeRegistryContext = createContext<ObjectTypeRegistryContextValue>({
  getObjectType: () => undefined,
  getAllObjectTypes: () => [],
  getByModule: () => [],
});

export function ObjectTypeRegistryProvider({ children }: { children: React.ReactNode }) {
  const [types, setTypes] = useState<Map<string, ObjectTypeDefinition>>(new Map());

  const register = useCallback((moduleId: string, definition: ObjectTypeDefinition) => {
    setTypes((prev) => {
      const next = new Map(prev);
      next.set(definition.type, { ...definition, moduleId });
      return next;
    });
  }, []);

  const unregister = useCallback((moduleId: string) => {
    setTypes((prev) => {
      const next = new Map(prev);
      for (const [key, def] of next) {
        if (def.moduleId === moduleId) next.delete(key);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onRegister = (ev: Event) => {
      const d = (ev as CustomEvent<ObjectTypeBridgePayload>).detail;
      if (!d?.moduleId || !d?.definition) return;
      register(d.moduleId, d.definition);
    };
    const onUnregister = (ev: Event) => {
      const d = (ev as CustomEvent<{ moduleId: string }>).detail;
      if (d?.moduleId) unregister(d.moduleId);
    };
    window.addEventListener(OBJECT_TYPE_REGISTER, onRegister);
    window.addEventListener(OBJECT_TYPE_UNREGISTER, onUnregister);
    return () => {
      window.removeEventListener(OBJECT_TYPE_REGISTER, onRegister);
      window.removeEventListener(OBJECT_TYPE_UNREGISTER, onUnregister);
    };
  }, [register, unregister]);

  const value = useMemo<ObjectTypeRegistryContextValue>(
    () => ({
      getObjectType: (type: string) => types.get(type),
      getAllObjectTypes: () => Array.from(types.values()),
      getByModule: (moduleId: string) =>
        Array.from(types.values()).filter((t) => t.moduleId === moduleId),
    }),
    [types],
  );

  return (
    <ObjectTypeRegistryContext.Provider value={value}>
      {children}
    </ObjectTypeRegistryContext.Provider>
  );
}

export function useObjectTypeRegistry(): ObjectTypeRegistryContextValue {
  return useContext(ObjectTypeRegistryContext);
}

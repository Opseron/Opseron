import { useEffect } from "react";
import {
  emitObjectTypeRegistration,
  emitObjectTypeUnregister,
  type ObjectTypeDefinition,
} from "../lib/objectTypeBridge";

export function useRegisterObjectType(
  moduleId: string,
  definition: ObjectTypeDefinition
): void {
  useEffect(() => {
    emitObjectTypeRegistration({ moduleId, definition });
    return () => emitObjectTypeUnregister(moduleId);
  }, [moduleId, definition]);
}

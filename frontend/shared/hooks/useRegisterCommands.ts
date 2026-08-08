import { useEffect } from "react";
import {
  emitCommandRegistration,
  emitCommandUnregister,
  type CommandDefinition,
} from "../lib/commandBridge";

/**
 * Registers commands with the shell while mounted.
 * Pass a stable array (module-level constant or useMemo) to avoid thrashing.
 */
export function useRegisterCommands(
  moduleId: string,
  commands: CommandDefinition[]
): void {
  useEffect(() => {
    emitCommandRegistration({ moduleId, commands });
    return () => emitCommandUnregister(moduleId);
  }, [moduleId, commands]);
}

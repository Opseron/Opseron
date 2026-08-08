import React, { createContext, useContext, useState, useCallback, useEffect, useMemo } from "react";
import {
  COMMAND_REGISTER,
  COMMAND_UNREGISTER,
  type CommandDefinition,
  type CommandBridgePayload,
} from "@shared/lib/commandBridge";
import { usePermissions } from "@shared/hooks/usePermissions";
import {
  loadAllShortcutOverrides,
  saveShortcutOverride,
} from "@shared/lib/shortcutStorage";

interface CommandRegistryContextValue {
  search: (query: string) => CommandDefinition[];
  getCommands: () => CommandDefinition[];
  getByCategory: (category: string) => CommandDefinition[];
  getByShortcut: (key: string) => CommandDefinition | undefined;
  shortcutOverrides: Record<string, string>;
  setShortcutOverride: (commandId: string, shortcut: string | null) => void;
  commands: CommandDefinition[];
}

const CommandRegistryContext = createContext<CommandRegistryContextValue>({
  search: () => [],
  getCommands: () => [],
  getByCategory: () => [],
  getByShortcut: () => undefined,
  shortcutOverrides: {},
  setShortcutOverride: () => {},
  commands: [],
});

const SYSTEM_COMMANDS: CommandDefinition[] = [
  { id: "theme:toggle", label: "Toggle Theme", keywords: ["dark", "light", "night", "mode"], category: "system", icon: "palette", shortcut: "Ctrl+Shift+T", module: "_shell" },
  { id: "screen:lock", label: "Lock Screen", keywords: ["lock", "secure"], category: "system", icon: "lock", shortcut: "Ctrl+L", module: "_shell" },
  { id: "sidebar:toggle", label: "Toggle Sidebar", keywords: ["sidebar", "nav", "collapse"], category: "system", icon: "layers", shortcut: "Ctrl+\\", module: "_shell" },
];

export function CommandRegistryProvider({ children }: { children: React.ReactNode }) {
  const [commands, setCommands] = useState<CommandDefinition[]>(SYSTEM_COMMANDS);
  const { can } = usePermissions();
  const [shortcutOverrides, setShortcutOverrides] = useState<Record<string, string>>(() => loadAllShortcutOverrides());

  const addCommands = useCallback((moduleId: string, newCmds: CommandDefinition[]) => {
    setCommands((prev) => {
      const existing = new Map(prev.map((c) => [c.id, c]));
      for (const cmd of newCmds) {
        if (!existing.has(cmd.id)) {
          existing.set(cmd.id, { ...cmd, module: cmd.module ?? moduleId });
        }
      }
      return Array.from(existing.values());
    });
  }, []);

  const removeCommands = useCallback((moduleId: string) => {
    setCommands((prev) => prev.filter((c) => c.module !== moduleId));
  }, []);

  useEffect(() => {
    const onRegister = (ev: Event) => {
      const d = (ev as CustomEvent<CommandBridgePayload>).detail;
      if (!d?.moduleId || !Array.isArray(d.commands)) return;
      addCommands(d.moduleId, d.commands);
    };
    const onUnregister = (ev: Event) => {
      const d = (ev as CustomEvent<{ moduleId: string }>).detail;
      if (d?.moduleId) removeCommands(d.moduleId);
    };
    window.addEventListener(COMMAND_REGISTER, onRegister);
    window.addEventListener(COMMAND_UNREGISTER, onUnregister);
    return () => {
      window.removeEventListener(COMMAND_REGISTER, onRegister);
      window.removeEventListener(COMMAND_UNREGISTER, onUnregister);
    };
  }, [addCommands, removeCommands]);

  const searchFn = useCallback(
    (query: string): CommandDefinition[] => {
      const q = query.toLowerCase().trim();
      const filtered = !q
        ? commands
        : commands.filter((cmd) => {
            const labelMatch = cmd.label.toLowerCase().includes(q);
            const keywordMatch = cmd.keywords.some((kw) => kw.toLowerCase().includes(q));
            const descMatch = cmd.description?.toLowerCase().includes(q);
            return labelMatch || keywordMatch || descMatch;
          });

      return filtered
        .filter((cmd) => !cmd.requiredPermission || can(cmd.requiredPermission, { module: cmd.module }))
        .slice(0, 30);
    },
    [commands, can],
  );

  const handleSetShortcutOverride = useCallback((commandId: string, shortcut: string | null) => {
    saveShortcutOverride(commandId, shortcut);
    setShortcutOverrides((prev) => {
      const next = { ...prev };
      if (shortcut) {
        next[commandId] = shortcut;
      } else {
        delete next[commandId];
      }
      return next;
    });
  }, []);

  const getByShortcut = useCallback(
    (key: string): CommandDefinition | undefined => {
      const normalizedKey = key.toLowerCase();
      // Check overrides first
      const overrideEntry = Object.entries(shortcutOverrides).find(
        ([, val]) => val.toLowerCase() === normalizedKey,
      );
      if (overrideEntry) {
        return commands.find((c) => c.id === overrideEntry[0]);
      }
      return commands.find((c) => c.shortcut?.toLowerCase() === normalizedKey);
    },
    [commands, shortcutOverrides],
  );

  const value = useMemo(
    () => ({
      search: searchFn,
      getCommands: () => commands,
      getByCategory: (category: string) => commands.filter((c) => c.category === category),
      getByShortcut,
      shortcutOverrides,
      setShortcutOverride: handleSetShortcutOverride,
      commands,
    }),
    [searchFn, commands, getByShortcut, shortcutOverrides, handleSetShortcutOverride],
  );

  return (
    <CommandRegistryContext.Provider value={value}>
      {children}
    </CommandRegistryContext.Provider>
  );
}

export function useCommandRegistry(): CommandRegistryContextValue {
  return useContext(CommandRegistryContext);
}

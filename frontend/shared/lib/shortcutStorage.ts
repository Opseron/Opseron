import type { CommandDefinition } from "./commandBridge";

const STORAGE_KEY_PREFIX = "op:shortcut:";

function getStorageKey(commandId: string): string {
  return `${STORAGE_KEY_PREFIX}${commandId}`;
}

export function loadShortcutOverride(commandId: string): string | undefined {
  try {
    const val = localStorage.getItem(getStorageKey(commandId));
    return val ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveShortcutOverride(commandId: string, shortcut: string | null): void {
  try {
    if (shortcut) {
      localStorage.setItem(getStorageKey(commandId), shortcut);
    } else {
      localStorage.removeItem(getStorageKey(commandId));
    }
  } catch { /* storage unavailable */ }
}

export function loadAllShortcutOverrides(): Record<string, string> {
  try {
    const overrides: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(STORAGE_KEY_PREFIX)) {
        const commandId = key.slice(STORAGE_KEY_PREFIX.length);
        const val = localStorage.getItem(key);
        if (val) overrides[commandId] = val;
      }
    }
    return overrides;
  } catch {
    return {};
  }
}

export function clearShortcutOverrides(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(STORAGE_KEY_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch { /* storage unavailable */ }
}

export function resolveShortcut(command: CommandDefinition, overrides: Record<string, string>): string | undefined {
  return overrides[command.id] ?? command.shortcut;
}

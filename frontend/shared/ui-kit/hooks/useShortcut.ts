import { useEffect } from "react";

type Modifier = "ctrl" | "meta" | "shift" | "alt";

export function useShortcut(
  keys: string[],
  handler: (e: KeyboardEvent) => void,
  modifiers: Modifier[] = [],
) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mods = {
        ctrl: e.ctrlKey,
        meta: e.metaKey,
        shift: e.shiftKey,
        alt: e.altKey,
      };
      const allModsMatch = modifiers.every((m) => mods[m]);
      const noExtraMods = modifiers.length === 0
        ? !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
        : true;

      if (allModsMatch && noExtraMods && keys.includes(e.key.toLowerCase())) {
        e.preventDefault();
        handler(e);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [keys, handler, modifiers]);
}

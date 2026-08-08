import { useState, useEffect, useRef } from "react";
import { useSearchRegistry } from "../contexts/SearchRegistryContext";

export interface SearchSuggestion {
  text: string;
  providerId?: string;
}

/**
 * Collects prefix-based suggestions from all registered search providers.
 * Debounced at 200ms.
 */
export function useSearchSuggestions(prefix: string, limit = 5): SearchSuggestion[] {
  const { providers } = useSearchRegistry();
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(async () => {
      if (!prefix.trim()) {
        setSuggestions([]);
        return;
      }

      const results = await Promise.allSettled(
        providers.map(async (p) => {
          if (!p.suggest) return [];
          const words = await Promise.resolve(p.suggest(prefix, limit));
          return words.map((w) => ({ text: w, providerId: p.id }));
        }),
      );
      const flat: SearchSuggestion[] = [];
      for (const r of results) {
        if (r.status === "fulfilled") flat.push(...r.value);
      }
      setSuggestions(flat.slice(0, limit));
    }, 200);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [prefix, providers, limit]);

  return suggestions;
}

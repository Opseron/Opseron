import React, { createContext, useContext, useState, useCallback, useMemo, useEffect } from "react";
import type { ModuleSearchProvider, SearchResult } from "../lib/searchBridge";

interface SearchRegistryValue {
  providers: ModuleSearchProvider[];
  registerProvider: (moduleId: string, provider: ModuleSearchProvider) => () => void;
  multiSearch: (term: string, limit?: number) => Promise<SearchResult[]>;
}

const SearchRegistryContext = createContext<SearchRegistryValue | null>(null);

export function SearchRegistryProvider({ children }: { children: React.ReactNode }) {
  const [providers, setProviders] = useState<ModuleSearchProvider[]>([]);

  const registerProvider = useCallback(
    (moduleId: string, provider: ModuleSearchProvider): (() => void) => {
      const tagged = { ...provider, id: `${moduleId}:${provider.id}` };
      setProviders((prev) => {
        const existing = prev.findIndex((p) => p.id === tagged.id);
        if (existing >= 0) {
          const copy = [...prev];
          copy[existing] = tagged;
          return copy;
        }
        return [...prev, tagged];
      });
      return () => {
        setProviders((prev) => prev.filter((p) => p.id !== tagged.id));
      };
    },
    [],
  );

  const multiSearch = useCallback(
    async (term: string, limit = 5): Promise<SearchResult[]> => {
      if (providers.length === 0) return [];
      const results = await Promise.allSettled(
        providers.map((p) => Promise.resolve(p.search(term, limit))),
      );
      const merged: SearchResult[] = [];
      for (const r of results) {
        if (r.status === "fulfilled") {
          merged.push(...r.value);
        }
      }
      return merged
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.title.localeCompare(b.title))
        .slice(0, limit * providers.length || 20);
    },
    [providers],
  );

  const value = useMemo(
    () => ({ providers, registerProvider, multiSearch }),
    [providers, registerProvider, multiSearch],
  );

  return (
    <SearchRegistryContext.Provider value={value}>
      {children}
    </SearchRegistryContext.Provider>
  );
}

export function useSearchRegistry(): SearchRegistryValue {
  const ctx = useContext(SearchRegistryContext);
  if (!ctx) throw new Error("useSearchRegistry must be used within SearchRegistryProvider");
  return ctx;
}

/**
 * Hook for modules to register a search provider.
 * Unregisters automatically on unmount.
 */
export function useRegisterSearchProvider(
  moduleId: string,
  provider: ModuleSearchProvider | null,
): void {
  const { registerProvider } = useSearchRegistry();

  useEffect(() => {
    if (!provider) return;
    const unregister = registerProvider(moduleId, provider);
    return unregister;
  }, [moduleId, provider, registerProvider]);
}

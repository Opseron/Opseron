import React, { createContext, useContext, useState, useCallback, useMemo } from "react";
import api from "@shared/lib/apiClient";
import type { AuthUser } from "@shared/contexts/AuthContext";
import type { SearchResult, SearchApiResponse, SearchQuery } from "@shared/lib/searchBridge";
import { useAuth } from "@shared/contexts/AuthContext";

type SearchMode = "default" | "people" | "nav" | "help";

interface SearchState {
  results: SearchResult[];
  navResults: { label: string; description: string; url: string; keywords: string }[];
  helpResults: { q: string; answer: string; url?: string }[];
  loading: boolean;
  error: boolean;
}

interface SearchContextValue {
  state: SearchState;
  search: (query: SearchQuery) => void;
  clear: () => void;
  mode: SearchMode;
  recentSearches: string[];
  clearRecent: () => void;
}

const SearchContext = createContext<SearchContextValue>({
  state: { results: [], navResults: [], helpResults: [], loading: false, error: false },
  search: () => {},
  clear: () => {},
  mode: "default",
  recentSearches: [],
  clearRecent: () => {},
});

const RECENT_SEARCHES_KEY = "op:search:recent";
const MAX_RECENT = 10;

function loadRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function saveRecent(term: string) {
  const recent = loadRecent().filter((s) => s !== term);
  recent.unshift(term);
  localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(recent.slice(0, MAX_RECENT)));
}

function getReadableEntityTypes(user: AuthUser | null): Set<string> | "all" {
  if (!user) return new Set();
  if (user.role === "admin") return "all";
  const readable = new Set<string>();
  for (const perm of user.permissions ?? []) {
    if (perm.endsWith(":read")) {
      readable.add(perm.slice(0, perm.length - 5));
    }
  }
  return readable;
}

const TYPE_TO_PERMISSION: Record<string, string> = {
  user: "users", lead: "leads", vendor: "vendors", ticket: "tickets",
  project: "projects", quotation: "quotations", knowledge: "knowledge",
  contact: "contacts", account: "crm", opportunity: "leads", campaign: "marketing",
  "service-order": "service", equipment: "service", order: "commerce",
  contract: "commerce", invoice: "finance", "finance-account": "finance",
  employee: "hr", product: "catalog", sku: "catalog",
};

function isResultPermitted(result: SearchResult, readable: Set<string> | "all"): boolean {
  if (readable === "all") return true;
  const permKey = TYPE_TO_PERMISSION[result.type] ?? result.type;
  return readable.has(result.type) || readable.has(permKey);
}

export function SearchProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [state, setState] = useState<SearchState>({
    results: [], navResults: [], helpResults: [], loading: false, error: false,
  });
  const [mode, setMode] = useState<SearchMode>("default");
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecent);
  const readable = useMemo(() => getReadableEntityTypes(user), [user]);

  const doDefaultSearch = useCallback(async (term: string, limit = 20) => {
    setState((s) => ({ ...s, loading: true, error: false }));
    try {
      const { data } = await api.get<SearchApiResponse>(`/api/search?q=${encodeURIComponent(term)}&limit=${limit}`);
      let flat: SearchResult[] = [];
      if (data.results) {
        if (Array.isArray(data.results)) {
          flat = (data.results as unknown as SearchResult[]).filter(Boolean);
        } else {
          flat = (Object.values(data.results) as SearchResult[][]).flat().filter(Boolean);
        }
      }
      const permitted = flat.filter((r) => isResultPermitted(r, readable));
      setState((s) => ({ ...s, results: permitted, loading: false }));
    } catch {
      setState((s) => ({ ...s, results: [], loading: false, error: true }));
    }
  }, [readable]);

  const search = useCallback(
    (query: SearchQuery) => {
      const { term, mode: searchMode, limit } = query;
      setMode(searchMode);

      if (term.length < 1) {
        setState({ results: [], navResults: [], helpResults: [], loading: false, error: false });
        return;
      }

      if (searchMode === "nav") {
        setState((s) => ({ ...s, navResults: [], loading: false, error: false }));
        return;
      }

      if (searchMode === "help") {
        setState((s) => ({ ...s, helpResults: [], loading: false, error: false }));
        return;
      }

      if (term.length < 2) return;

      saveRecent(term);
      setRecentSearches(loadRecent());

      doDefaultSearch(term, limit);
    },
    [doDefaultSearch],
  );

  const clear = useCallback(() => {
    setState({ results: [], navResults: [], helpResults: [], loading: false, error: false });
    setMode("default");
  }, []);

  const clearRecent = useCallback(() => {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
    setRecentSearches([]);
  }, []);

  const value = useMemo(
    () => ({ state, search, clear, mode, recentSearches, clearRecent }),
    [state, search, clear, mode, recentSearches, clearRecent],
  );

  return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>;
}

export function useSearch(): SearchContextValue {
  return useContext(SearchContext);
}
